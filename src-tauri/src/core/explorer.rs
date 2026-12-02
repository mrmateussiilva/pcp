use crate::core::imaging::{px_to_cm, DPI_FALLBACK};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use chrono::{DateTime, Local};
use fast_image_resize as fr;
use image::codecs::jpeg::JpegEncoder;
use image::GenericImageView;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufReader, Cursor};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;
use tiff::decoder::{Decoder, Limits};
use tiff::tags::Tag;

static PREVIEW_CACHE: OnceLock<Mutex<HashMap<String, (u64, u64, ImagemPreviewInfo)>>> =
    OnceLock::new();
static HEAVY_DECODE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static GERACAO_NAVEGACAO: AtomicU64 = AtomicU64::new(0);

pub fn set_geracao_navegacao(geracao: u64) {
    GERACAO_NAVEGACAO.fetch_max(geracao, Ordering::SeqCst);
}

fn geracao_obsoleta(geracao: Option<u64>) -> bool {
    if let Some(g) = geracao {
        g < GERACAO_NAVEGACAO.load(Ordering::Relaxed)
    } else {
        false
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct CacheLoteQuery {
    pub caminho: String,
    pub tamanho_bytes: u64,
    pub modificado_ms: i64,
}

/// Consulta cache RAM + SSD local em paralelo (ZERO I/O na rede Z:\) para todos os itens de uma pasta.
pub fn carregar_cache_lote(itens: &[CacheLoteQuery]) -> HashMap<String, ImagemPreviewInfo> {
    if itens.is_empty() {
        return HashMap::new();
    }

    // 1. Primeiro pega o que já está em RAM com um único lock
    let mut resultados = HashMap::with_capacity(itens.len());
    let mut faltantes = Vec::new();
    {
        let cache = get_preview_cache().lock().unwrap();
        for it in itens {
            let mtime = it.modificado_ms.max(0) as u64;
            if let Some((c_sz, c_mt, info)) = cache.get(&it.caminho) {
                if *c_sz == it.tamanho_bytes && *c_mt == mtime {
                    resultados.insert(it.caminho.clone(), info.clone());
                    continue;
                }
            }
            faltantes.push(it);
        }
    }

    if faltantes.is_empty() {
        return resultados;
    }

    // 2. Consulta SSD local em paralelo via Rayon (leitura local <5ms para dezenas de itens)
    let achados_ssd: Vec<(String, u64, u64, ImagemPreviewInfo)> = faltantes
        .par_iter()
        .filter_map(|it| {
            let mtime = it.modificado_ms.max(0) as u64;
            let key = thumb_cache_key(&it.caminho, it.tamanho_bytes, mtime);
            tentar_ler_cache_disco(&key).map(|info| (it.caminho.clone(), it.tamanho_bytes, mtime, info))
        })
        .collect();

    if !achados_ssd.is_empty() {
        let mut cache = get_preview_cache().lock().unwrap();
        if cache.len() + achados_ssd.len() > 800 {
            cache.clear();
        }
        for (caminho, sz, mt, info) in achados_ssd {
            cache.insert(caminho.clone(), (sz, mt, info.clone()));
            resultados.insert(caminho, info);
        }
    }

    resultados
}

fn get_preview_cache() -> &'static Mutex<HashMap<String, (u64, u64, ImagemPreviewInfo)>> {
    PREVIEW_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn get_heavy_decode_lock() -> &'static Mutex<()> {
    HEAVY_DECODE_LOCK.get_or_init(|| Mutex::new(()))
}

fn thumb_cache_dir() -> PathBuf {
    dirs::cache_dir()
        .unwrap_or_else(|| dirs::data_local_dir().unwrap_or_else(|| PathBuf::from(".")))
        .join("pcp-central")
        .join("thumbcache")
}

fn thumb_cache_key(caminho: &str, tamanho: u64, mtime_ms: u64) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut h1 = DefaultHasher::new();
    caminho.to_lowercase().hash(&mut h1);
    let k1 = h1.finish();

    let mut h2 = DefaultHasher::new();
    (tamanho, mtime_ms).hash(&mut h2);
    let k2 = h2.finish();

    format!("{:016x}_{:016x}", k1, k2)
}

fn thumb_protocol_url(key: &str) -> String {
    #[cfg(windows)]
    {
        format!("http://pcpthumb.localhost/{key}.jpg")
    }
    #[cfg(not(windows))]
    {
        format!("pcpthumb://localhost/{key}.jpg")
    }
}

/// Serve miniaturas diretamente do SSD local via protocolo nativo `pcpthumb://`
/// (elimina 100% do tráfego base64 no IPC e ativa o cache HTTP nativo do WebView2/WebKit).
pub fn servir_miniatura_protocolo(
    req: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let raw_path = req.uri().path().trim_start_matches('/');
    // Validação estrita do nome: apenas hexadecimal, '_' e extensão '.jpg' (zero path traversal)
    let valido = raw_path.ends_with(".jpg")
        && raw_path.len() > 4
        && raw_path.len() <= 64
        && raw_path[..raw_path.len() - 4]
            .bytes()
            .all(|b| b.is_ascii_hexdigit() || b == b'_');

    if !valido {
        return tauri::http::Response::builder()
            .status(400)
            .body(Vec::new())
            .unwrap_or_default();
    }

    let jpg_path = thumb_cache_dir().join(raw_path);
    match fs::read(&jpg_path) {
        Ok(bytes) => tauri::http::Response::builder()
            .status(200)
            .header("Content-Type", "image/jpeg")
            .header("Cache-Control", "public, max-age=31536000, immutable")
            .header("Access-Control-Allow-Origin", "*")
            .body(bytes)
            .unwrap_or_default(),
        Err(_) => tauri::http::Response::builder()
            .status(404)
            .body(Vec::new())
            .unwrap_or_default(),
    }
}

/// Remove entradas antigas do cache em SSD caso ultrapasse 3.000 arquivos (~1.500 imagens).
pub fn podar_cache_disco_se_necessario() {
    let dir = thumb_cache_dir();
    let entries = match fs::read_dir(&dir) {
        Ok(e) => e,
        Err(_) => return,
    };
    let mut arquivos: Vec<(PathBuf, u64)> = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let mt = entry
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        arquivos.push((p, mt));
    }
    const LIMITE_ARQUIVOS: usize = 3000;
    const ALVO_POS_PODA: usize = 2000;
    if arquivos.len() <= LIMITE_ARQUIVOS {
        return;
    }
    arquivos.sort_by_key(|(_, mt)| *mt);
    let remover = arquivos.len().saturating_sub(ALVO_POS_PODA);
    for (p, _) in arquivos.into_iter().take(remover) {
        let _ = fs::remove_file(p);
    }
}

/// Lê os bytes JPEG de uma miniatura já salva no cache SSD (usado pela busca reversa por imagem).
pub fn ler_bytes_miniatura_cache(caminho: &str) -> Option<Vec<u8>> {
    let meta = fs::metadata(caminho).ok()?;
    let tamanho = meta.len();
    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let key = thumb_cache_key(caminho, tamanho, mtime_ms);
    fs::read(thumb_cache_dir().join(format!("{key}.jpg"))).ok()
}

fn tentar_ler_cache_disco(key: &str) -> Option<ImagemPreviewInfo> {
    let dir = thumb_cache_dir();
    let json_path = dir.join(format!("{key}.json"));
    let jpg_path = dir.join(format!("{key}.jpg"));

    if !json_path.is_file() || !jpg_path.is_file() {
        return None;
    }

    let meta_str = fs::read_to_string(&json_path).ok()?;
    let mut info: ImagemPreviewInfo = serde_json::from_str(&meta_str).ok()?;

    // Serve via protocolo nativo pcpthumb:// (sem ler nem codificar o JPEG em base64!)
    info.miniatura_data_url = Some(thumb_protocol_url(key));
    Some(info)
}

fn salvar_em_cache_disco(key: &str, info: &ImagemPreviewInfo, jpg_bytes: &[u8]) {
    let dir = thumb_cache_dir();
    if let Err(_) = fs::create_dir_all(&dir) {
        return;
    }
    let json_path = dir.join(format!("{key}.json"));
    let jpg_path = dir.join(format!("{key}.jpg"));

    let mut meta_info = info.clone();
    meta_info.miniatura_data_url = None;
    if let Ok(json_str) = serde_json::to_string(&meta_info) {
        let _ = fs::write(&json_path, json_str);
    }
    let _ = fs::write(&jpg_path, jpg_bytes);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExplorerConfig {
    #[serde(default)]
    pub favoritos: Vec<String>,
    #[serde(default = "default_modo_visao")]
    pub modo_visao: String, // "lista" | "grade"
    #[serde(default)]
    pub mostrar_ocultos: bool,
    #[serde(default = "default_true")]
    pub mostrar_preview: bool,
    #[serde(default)]
    pub ultima_pasta: Option<String>,
}

fn default_modo_visao() -> String {
    "grade".to_string()
}

fn default_true() -> bool {
    true
}

impl Default for ExplorerConfig {
    fn default() -> Self {
        Self {
            favoritos: Vec::new(),
            modo_visao: default_modo_visao(),
            mostrar_ocultos: false,
            mostrar_preview: true,
            ultima_pasta: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExplorerRaiz {
    pub nome: String,
    pub caminho: String,
    pub grupo: String, // "pcp" | "usuario" | "unidade"
    pub icone: String, // "calendar" | "harddrive" | "home" | "desktop" | "download" | "folder"
    pub existe: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BreadcrumbItem {
    pub nome: String,
    pub caminho: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExplorerItem {
    pub nome: String,
    pub caminho: String,
    pub eh_pasta: bool,
    pub extensao: String,
    pub tamanho_bytes: u64,
    pub modificado_ms: i64,
    pub modificado_fmt: String,
    pub oculto: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExplorerListagem {
    pub caminho: String,
    pub pai: Option<String>,
    pub breadcrumbs: Vec<BreadcrumbItem>,
    pub itens: Vec<ExplorerItem>,
    pub total_pastas: usize,
    pub total_arquivos: usize,
    pub tamanho_total: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OperacaoResultado {
    pub ok: usize,
    pub falhas: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImagemPreviewInfo {
    pub largura_px: u32,
    pub altura_px: u32,
    pub dpi_x: f64,
    pub dpi_y: f64,
    pub largura_cm: f64,
    pub altura_cm: f64,
    pub modo_cor: String,
    pub tem_icc: bool,
    pub miniatura_data_url: Option<String>,
}

/// Lista unidades montadas, pastas do usuário e atalhos PCP (Drive Base + Pasta do Dia).
pub fn listar_raizes(base_pcp: &str, pasta_dia: &Path) -> Vec<ExplorerRaiz> {
    let mut raizes = Vec::new();

    // 1. Atalhos PCP
    let dia_str = pasta_dia.to_string_lossy().to_string();
    raizes.push(ExplorerRaiz {
        nome: "Pasta do Dia".to_string(),
        caminho: dia_str,
        grupo: "pcp".to_string(),
        icone: "calendar".to_string(),
        existe: pasta_dia.exists(),
    });

    let base_path = Path::new(base_pcp);
    raizes.push(ExplorerRaiz {
        nome: format!("Base ({})", base_pcp.trim_end_matches(['\\', '/'])),
        caminho: base_pcp.to_string(),
        grupo: "pcp".to_string(),
        icone: "harddrive".to_string(),
        existe: base_path.exists(),
    });

    // 2. Pastas do usuário
    if let Some(p) = dirs::desktop_dir() {
        raizes.push(ExplorerRaiz {
            nome: "Área de Trabalho".to_string(),
            caminho: p.to_string_lossy().to_string(),
            grupo: "usuario".to_string(),
            icone: "desktop".to_string(),
            existe: p.exists(),
        });
    }
    if let Some(p) = dirs::download_dir() {
        raizes.push(ExplorerRaiz {
            nome: "Downloads".to_string(),
            caminho: p.to_string_lossy().to_string(),
            grupo: "usuario".to_string(),
            icone: "download".to_string(),
            existe: p.exists(),
        });
    }
    if let Some(p) = dirs::document_dir() {
        raizes.push(ExplorerRaiz {
            nome: "Documentos".to_string(),
            caminho: p.to_string_lossy().to_string(),
            grupo: "usuario".to_string(),
            icone: "folder".to_string(),
            existe: p.exists(),
        });
    }
    if let Some(p) = dirs::picture_dir() {
        raizes.push(ExplorerRaiz {
            nome: "Imagens".to_string(),
            caminho: p.to_string_lossy().to_string(),
            grupo: "usuario".to_string(),
            icone: "image".to_string(),
            existe: p.exists(),
        });
    }
    if let Some(p) = dirs::home_dir() {
        raizes.push(ExplorerRaiz {
            nome: "Usuário (Home)".to_string(),
            caminho: p.to_string_lossy().to_string(),
            grupo: "usuario".to_string(),
            icone: "home".to_string(),
            existe: p.exists(),
        });
    }

    // 3. Unidades do sistema
    #[cfg(windows)]
    {
        for letra in b'A'..=b'Z' {
            let unidade = format!("{}:\\", letra as char);
            let p = Path::new(&unidade);
            if p.exists() {
                raizes.push(ExplorerRaiz {
                    nome: format!("Disco ({}:)", letra as char),
                    caminho: unidade,
                    grupo: "unidade".to_string(),
                    icone: "harddrive".to_string(),
                    existe: true,
                });
            }
        }
    }

    #[cfg(not(windows))]
    {
        raizes.push(ExplorerRaiz {
            nome: "Raiz (/)".to_string(),
            caminho: "/".to_string(),
            grupo: "unidade".to_string(),
            icone: "harddrive".to_string(),
            existe: true,
        });

        for mount_root in ["/mnt", "/media"] {
            let mp = Path::new(mount_root);
            if let Ok(entries) = fs::read_dir(mp) {
                for entry in entries.flatten() {
                    let ep = entry.path();
                    if !ep.is_dir() {
                        continue;
                    }
                    // Em /media/$USER/*, listar os volumes internos se existirem
                    if mount_root == "/media" {
                        if let Ok(sub) = fs::read_dir(&ep) {
                            let mut achou_sub = false;
                            for s in sub.flatten() {
                                if s.path().is_dir() {
                                    achou_sub = true;
                                    let nome = s.file_name().to_string_lossy().to_string();
                                    raizes.push(ExplorerRaiz {
                                        nome,
                                        caminho: s.path().to_string_lossy().to_string(),
                                        grupo: "unidade".to_string(),
                                        icone: "harddrive".to_string(),
                                        existe: true,
                                    });
                                }
                            }
                            if achou_sub {
                                continue;
                            }
                        }
                    }
                    let nome = entry.file_name().to_string_lossy().to_string();
                    raizes.push(ExplorerRaiz {
                        nome: format!("{mount_root}/{nome}"),
                        caminho: ep.to_string_lossy().to_string(),
                        grupo: "unidade".to_string(),
                        icone: "harddrive".to_string(),
                        existe: true,
                    });
                }
            }
        }
    }

    raizes
}

fn montar_breadcrumbs(path: &Path) -> Vec<BreadcrumbItem> {
    let mut crumbs = Vec::new();
    let mut acumulado = PathBuf::new();

    for comp in path.components() {
        match comp {
            Component::Prefix(prefix) => {
                acumulado.push(prefix.as_os_str());
                let nome = prefix.as_os_str().to_string_lossy().to_string();
                let mut com_barra = acumulado.clone();
                com_barra.push(std::path::MAIN_SEPARATOR.to_string());
                crumbs.push(BreadcrumbItem {
                    nome,
                    caminho: com_barra.to_string_lossy().to_string(),
                });
            }
            Component::RootDir => {
                acumulado.push(comp.as_os_str());
                if crumbs.is_empty() {
                    crumbs.push(BreadcrumbItem {
                        nome: "/".to_string(),
                        caminho: "/".to_string(),
                    });
                }
            }
            Component::Normal(part) => {
                acumulado.push(part);
                crumbs.push(BreadcrumbItem {
                    nome: part.to_string_lossy().to_string(),
                    caminho: acumulado.to_string_lossy().to_string(),
                });
            }
            _ => {}
        }
    }

    crumbs
}

#[cfg(windows)]
fn is_hidden(path: &Path, meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
    let name_hidden = path
        .file_name()
        .map(|n| n.to_string_lossy().starts_with('.'))
        .unwrap_or(false);
    name_hidden || (meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN) != 0
}

#[cfg(not(windows))]
fn is_hidden(path: &Path, _meta: &fs::Metadata) -> bool {
    path.file_name()
        .map(|n| n.to_string_lossy().starts_with('.'))
        .unwrap_or(false)
}

pub fn listar_diretorio(caminho: &str, mostrar_ocultos: bool) -> Result<ExplorerListagem, String> {
    let raw = PathBuf::from(caminho.trim());
    if !raw.exists() {
        return Err(format!("Caminho não encontrado: {caminho}"));
    }
    if !raw.is_dir() {
        return Err(format!("O caminho não é uma pasta: {caminho}"));
    }

    // Evita prefixo \\?\ no Windows mantendo caminho limpo
    let dir_path = {
        let canon = fs::canonicalize(&raw).unwrap_or(raw);
        let s = canon.to_string_lossy();
        if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
            PathBuf::from(format!(r"\\{stripped}"))
        } else if let Some(stripped) = s.strip_prefix(r"\\?\") {
            PathBuf::from(stripped)
        } else {
            canon
        }
    };

    let entries =
        fs::read_dir(&dir_path).map_err(|e| format!("Não foi possível abrir a pasta: {e}"))?;

    let mut itens = Vec::new();
    let mut total_pastas = 0usize;
    let mut total_arquivos = 0usize;
    let mut tamanho_total = 0u64;

    for entry in entries.flatten() {
        let ep = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        let oculto = is_hidden(&ep, &meta);
        if oculto && !mostrar_ocultos {
            continue;
        }

        let eh_pasta = meta.is_dir();
        let nome = entry.file_name().to_string_lossy().to_string();
        let extensao = if eh_pasta {
            String::new()
        } else {
            ep.extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default()
        };

        let tamanho_bytes = if eh_pasta { 0 } else { meta.len() };
        let (modificado_ms, modificado_fmt) = meta
            .modified()
            .ok()
            .and_then(|st| {
                let dur = st.duration_since(UNIX_EPOCH).ok()?;
                let dt: DateTime<Local> = st.into();
                Some((
                    dur.as_millis() as i64,
                    dt.format("%d/%m/%Y %H:%M").to_string(),
                ))
            })
            .unwrap_or((0, "—".to_string()));

        if eh_pasta {
            total_pastas += 1;
        } else {
            total_arquivos += 1;
            tamanho_total = tamanho_total.saturating_add(tamanho_bytes);
        }

        itens.push(ExplorerItem {
            nome,
            caminho: ep.to_string_lossy().to_string(),
            eh_pasta,
            extensao,
            tamanho_bytes,
            modificado_ms,
            modificado_fmt,
            oculto,
        });
    }

    // Ordenação padrão estilo Windows: pastas primeiro, depois arquivos (A-Z case-insensitive)
    itens.sort_by(|a, b| {
        b.eh_pasta
            .cmp(&a.eh_pasta)
            .then_with(|| a.nome.to_lowercase().cmp(&b.nome.to_lowercase()))
    });

    let pai = dir_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(|p| p.to_string_lossy().to_string());

    let breadcrumbs = montar_breadcrumbs(&dir_path);

    Ok(ExplorerListagem {
        caminho: dir_path.to_string_lossy().to_string(),
        pai,
        breadcrumbs,
        itens,
        total_pastas,
        total_arquivos,
        tamanho_total,
    })
}

pub fn criar_pasta(pai: &str, nome: &str) -> Result<String, String> {
    let limpo = nome.trim();
    if limpo.is_empty() || limpo.contains(['/', '\\']) || limpo == "." || limpo == ".." {
        return Err("Nome de pasta inválido.".to_string());
    }
    let destino = Path::new(pai).join(limpo);
    if destino.exists() {
        return Err(format!("Já existe um item chamado '{limpo}'."));
    }
    fs::create_dir(&destino).map_err(|e| format!("Erro ao criar pasta: {e}"))?;
    Ok(destino.to_string_lossy().to_string())
}

pub fn renomear_item(caminho: &str, novo_nome: &str) -> Result<String, String> {
    let limpo = novo_nome.trim();
    if limpo.is_empty() || limpo.contains(['/', '\\']) || limpo == "." || limpo == ".." {
        return Err("Nome inválido.".to_string());
    }
    let origem = Path::new(caminho);
    let pai = origem
        .parent()
        .ok_or_else(|| "Não é possível renomear o diretório raiz.".to_string())?;
    let destino = pai.join(limpo);
    if destino == origem {
        return Ok(caminho.to_string());
    }
    if destino.exists() {
        return Err(format!("Já existe um item chamado '{limpo}'."));
    }
    fs::rename(origem, &destino).map_err(|e| format!("Erro ao renomear: {e}"))?;
    Ok(destino.to_string_lossy().to_string())
}

pub fn excluir_itens(caminhos: &[String]) -> OperacaoResultado {
    let mut ok = 0usize;
    let mut falhas = Vec::new();
    for c in caminhos {
        let p = Path::new(c);
        let res = if p.is_dir() {
            fs::remove_dir_all(p)
        } else {
            fs::remove_file(p)
        };
        match res {
            Ok(_) => ok += 1,
            Err(e) => {
                let nome = p
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| c.clone());
                falhas.push(format!("{nome}: {e}"));
            }
        }
    }
    OperacaoResultado { ok, falhas }
}

fn resolver_conflito_nome(destino_dir: &Path, nome: &str, eh_pasta: bool) -> PathBuf {
    let candidato = destino_dir.join(nome);
    if !candidato.exists() {
        return candidato;
    }

    let (stem, ext) = if eh_pasta {
        (nome.to_string(), String::new())
    } else {
        let p = Path::new(nome);
        let s = p
            .file_stem()
            .map(|x| x.to_string_lossy().to_string())
            .unwrap_or_else(|| nome.to_string());
        let e = p
            .extension()
            .map(|x| format!(".{}", x.to_string_lossy()))
            .unwrap_or_default();
        (s, e)
    };

    for i in 1..=999 {
        let sufixo = if i == 1 {
            " - Copia".to_string()
        } else {
            format!(" - Copia ({i})")
        };
        let tentativa = destino_dir.join(format!("{stem}{sufixo}{ext}"));
        if !tentativa.exists() {
            return tentativa;
        }
    }
    destino_dir.join(format!("{stem}_{}{ext}", chrono::Local::now().timestamp()))
}

fn copiar_dir_recursivo(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Erro ao criar pasta destino: {e}"))?;
    let entries = fs::read_dir(src).map_err(|e| format!("Erro ao ler pasta origem: {e}"))?;
    for entry in entries.flatten() {
        let ep = entry.path();
        let target = dst.join(entry.file_name());
        if ep.is_dir() {
            copiar_dir_recursivo(&ep, &target)?;
        } else {
            fs::copy(&ep, &target).map_err(|e| format!("Erro ao copiar arquivo: {e}"))?;
        }
    }
    Ok(())
}

pub fn copiar_ou_mover_itens(
    origens: &[String],
    destino_dir: &str,
    mover: bool,
) -> OperacaoResultado {
    let dst_root = Path::new(destino_dir);
    let mut ok = 0usize;
    let mut falhas = Vec::new();

    if !dst_root.is_dir() {
        return OperacaoResultado {
            ok: 0,
            falhas: vec!["Pasta de destino inválida.".to_string()],
        };
    }

    for c in origens {
        let src = Path::new(c);
        let nome = match src.file_name() {
            Some(n) => n.to_string_lossy().to_string(),
            None => {
                falhas.push(format!("{c}: caminho inválido"));
                continue;
            }
        };

        // Impede copiar/mover pasta para dentro de si mesma
        if src.is_dir() && dst_root.starts_with(src) {
            falhas.push(format!("{nome}: não é possível colar uma pasta dentro dela mesma"));
            continue;
        }

        let eh_pasta = src.is_dir();

        if mover {
            let mut alvo = dst_root.join(&nome);
            if alvo == src {
                ok += 1;
                continue;
            }
            if alvo.exists() {
                alvo = resolver_conflito_nome(dst_root, &nome, eh_pasta);
            }
            match fs::rename(src, &alvo) {
                Ok(_) => ok += 1,
                Err(_) => {
                    // Fallback cross-device (ex: C:\ -> Z:\)
                    let res = if eh_pasta {
                        copiar_dir_recursivo(src, &alvo)
                            .and_then(|_| fs::remove_dir_all(src).map_err(|e| e.to_string()))
                    } else {
                        fs::copy(src, &alvo)
                            .map_err(|e| e.to_string())
                            .and_then(|_| fs::remove_file(src).map_err(|e| e.to_string()))
                    };
                    match res {
                        Ok(_) => ok += 1,
                        Err(e) => falhas.push(format!("{nome}: {e}")),
                    }
                }
            }
        } else {
            let alvo = resolver_conflito_nome(dst_root, &nome, eh_pasta);
            let res = if eh_pasta {
                copiar_dir_recursivo(src, &alvo)
            } else {
                fs::copy(src, &alvo).map(|_| ()).map_err(|e| e.to_string())
            };
            match res {
                Ok(_) => ok += 1,
                Err(e) => falhas.push(format!("{nome}: {e}")),
            }
        }
    }

    OperacaoResultado { ok, falhas }
}

/// Abre o diretório no gerenciador de arquivos nativo do SO selecionando o item quando suportado.
pub fn revelar_no_sistema(caminho: &str) -> Result<(), String> {
    let p = Path::new(caminho);
    if !p.exists() {
        return Err("Caminho não encontrado.".to_string());
    }

    #[cfg(windows)]
    {
        use std::process::Command;
        if p.is_dir() {
            Command::new("explorer")
                .arg(caminho)
                .spawn()
                .map_err(|e| format!("Erro ao abrir Explorer: {e}"))?;
        } else {
            Command::new("explorer")
                .arg(format!("/select,{caminho}"))
                .spawn()
                .map_err(|e| format!("Erro ao revelar arquivo no Explorer: {e}"))?;
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        use std::process::Command;
        let alvo = if p.is_dir() {
            p
        } else {
            p.parent().unwrap_or(p)
        };
        Command::new("xdg-open")
            .arg(alvo)
            .spawn()
            .map_err(|e| format!("Erro ao abrir gerenciador de arquivos: {e}"))?;
        Ok(())
    }
}

fn read_tiff_rational(decoder: &mut Decoder<BufReader<File>>, tag: Tag) -> Option<f64> {
    if let Ok(val) = decoder.get_tag(tag) {
        match val {
            tiff::decoder::ifd::Value::Rational(n, d) if d > 0 => Some(n as f64 / d as f64),
            tiff::decoder::ifd::Value::SRational(n, d) if d > 0 => Some(n as f64 / d as f64),
            tiff::decoder::ifd::Value::Unsigned(v) if v > 0 => Some(v as f64),
            tiff::decoder::ifd::Value::Short(v) if v > 0 => Some(v as f64),
            _ => None,
        }
    } else {
        None
    }
}

fn gerar_miniatura_rgb(rgb: &image::RgbImage, max_lado: u32) -> Option<(String, Vec<u8>)> {
    let (w, h) = rgb.dimensions();
    if w == 0 || h == 0 {
        return None;
    }

    let (nw, nh) = if w <= max_lado && h <= max_lado {
        (w, h)
    } else if w >= h {
        (
            max_lado,
            ((h as f64 * max_lado as f64) / w as f64).round().max(1.0) as u32,
        )
    } else {
        (
            ((w as f64 * max_lado as f64) / h as f64).round().max(1.0) as u32,
            max_lado,
        )
    };

    let resized = if nw == w && nh == h {
        rgb.clone()
    } else if w > max_lado * 4 || h > max_lado * 4 {
        // Redução em 2 passos para imagens gigantes (300 DPI):
        // 1º passo Nearest para 2x o tamanho final (instantâneo, sem interpolar 100M+ pixels)
        // 2º passo Bilinear para o tamanho final (nítido e ~10x mais rápido)
        let mid_w = (nw * 2).min(w).max(1);
        let mid_h = (nh * 2).min(h).max(1);
        let src = fr::images::ImageRef::new(w, h, rgb.as_raw(), fr::PixelType::U8x3).ok()?;
        let mut mid = fr::images::Image::new(mid_w, mid_h, fr::PixelType::U8x3);
        let mut resizer = fr::Resizer::new();
        let fast_opts = fr::ResizeOptions::new().resize_alg(fr::ResizeAlg::Nearest);
        resizer.resize(&src, &mut mid, Some(&fast_opts)).ok()?;

        let mut dst = fr::images::Image::new(nw, nh, fr::PixelType::U8x3);
        let smooth_opts =
            fr::ResizeOptions::new().resize_alg(fr::ResizeAlg::Convolution(fr::FilterType::Bilinear));
        resizer.resize(&mid, &mut dst, Some(&smooth_opts)).ok()?;
        image::RgbImage::from_raw(nw, nh, dst.into_vec())?
    } else {
        let src = fr::images::ImageRef::new(w, h, rgb.as_raw(), fr::PixelType::U8x3).ok()?;
        let mut dst = fr::images::Image::new(nw, nh, fr::PixelType::U8x3);
        let mut resizer = fr::Resizer::new();
        let opts =
            fr::ResizeOptions::new().resize_alg(fr::ResizeAlg::Convolution(fr::FilterType::Bilinear));
        resizer.resize(&src, &mut dst, Some(&opts)).ok()?;
        image::RgbImage::from_raw(nw, nh, dst.into_vec())?
    };

    let mut out = Cursor::new(Vec::new());
    let mut enc = JpegEncoder::new_with_quality(&mut out, 80);
    enc.encode(resized.as_raw(), nw, nh, image::ExtendedColorType::Rgb8)
        .ok()?;
    let bytes = out.into_inner();
    let data_url = format!("data:image/jpeg;base64,{}", BASE64.encode(&bytes));
    Some((data_url, bytes))
}

/// Extrai miniatura JPEG embutida na Tag 34377 (Photoshop 8BIM Image Resources, IDs 1036 RGB / 1033 BGR).
/// Permite obter o preview de TIFFs de 300-800 MB salvos pelo Photoshop em <5ms sem decodificar a imagem inteira.
fn extrair_miniatura_photoshop_8bim(data: &[u8], max_lado: u32) -> Option<(String, Vec<u8>)> {
    let mut i = 0usize;
    while i + 12 <= data.len() {
        if &data[i..i + 4] != b"8BIM" {
            // Tenta sincronizar no próximo marcador 8BIM
            if let Some(pos) = data[i + 1..].windows(4).position(|w| w == b"8BIM") {
                i += 1 + pos;
                continue;
            }
            break;
        }
        let res_id = u16::from_be_bytes([data[i + 4], data[i + 5]]);
        let name_len = data[i + 6] as usize;
        // Pascal string (1 byte len + chars) alinhada para tamanho par
        let name_block = if (name_len + 1) % 2 == 0 {
            name_len + 1
        } else {
            name_len + 2
        };
        let size_pos = i + 6 + name_block;
        if size_pos + 4 > data.len() {
            break;
        }
        let res_size = u32::from_be_bytes([
            data[size_pos],
            data[size_pos + 1],
            data[size_pos + 2],
            data[size_pos + 3],
        ]) as usize;
        let payload_start = size_pos + 4;
        let payload_end = payload_start.saturating_add(res_size);
        if payload_end > data.len() {
            break;
        }

        // 1036 = Photoshop 5.0+ Thumbnail (RGB JPEG), 1033 = Photoshop 4.0 Thumbnail (BGR JPEG)
        if (res_id == 1036 || res_id == 1033) && res_size > 28 {
            let payload = &data[payload_start..payload_end];
            let format = u32::from_be_bytes([payload[0], payload[1], payload[2], payload[3]]);
            let width = u32::from_be_bytes([payload[4], payload[5], payload[6], payload[7]]);
            let height = u32::from_be_bytes([payload[8], payload[9], payload[10], payload[11]]);
            // format == 1 significa kJpegRGB
            if format == 1 {
                let jpeg_slice = &payload[28..];
                if jpeg_slice.len() > 4 && jpeg_slice[0] == 0xFF && jpeg_slice[1] == 0xD8 {
                    // Caminho zero-decode: se for RGB (1036) e já couber em max_lado, devolve direto!
                    if res_id == 1036 && width > 0 && height > 0 && width <= max_lado && height <= max_lado {
                        let bytes = jpeg_slice.to_vec();
                        let data_url = format!("data:image/jpeg;base64,{}", BASE64.encode(&bytes));
                        return Some((data_url, bytes));
                    }
                    if let Ok(img) = image::load_from_memory(jpeg_slice) {
                        let mut rgb = img.to_rgb8();
                        if res_id == 1033 {
                            // Troca B <-> R (formato antigo BGR)
                            for px in rgb.pixels_mut() {
                                px.0.swap(0, 2);
                            }
                        }
                        if let Some(res) = gerar_miniatura_rgb(&rgb, max_lado) {
                            return Some(res);
                        }
                    }
                }
            }
        }

        // Avança para o próximo bloco (alinhado a 2 bytes)
        let padded_size = if res_size % 2 == 0 {
            res_size
        } else {
            res_size + 1
        };
        i = payload_start.saturating_add(padded_size);
    }
    None
}

/// Usa o cache nativo de miniaturas do Windows Explorer (IShellItemImageFactory / WIC)
/// para obter previews instantâneos sem decodificar TIFFs gigantes na CPU.
#[cfg(windows)]
fn tentar_miniatura_windows_shell(p: &Path, max_lado: u32) -> Option<(String, Vec<u8>)> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
    };
    use windows::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_INCACHEONLY, SIIGBF_THUMBNAILONLY,
    };

    let path_str = p.to_string_lossy();
    let clean = path_str.strip_prefix(r"\\?\").unwrap_or(&path_str);
    let hpath = HSTRING::from(clean);

    unsafe {
        let co_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let should_uninit = co_hr.is_ok();

        let res = (|| -> Option<(String, Vec<u8>)> {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(&hpath, None).ok()?;
            let size = SIZE {
                cx: max_lado as i32,
                cy: max_lado as i32,
            };
            // Tenta primeiro o cache instantâneo do Windows Explorer (<2ms); se não existir, gera via Shell/WIC
            let hbitmap = factory
                .GetImage(size, SIIGBF_THUMBNAILONLY | SIIGBF_INCACHEONLY | SIIGBF_BIGGERSIZEOK)
                .or_else(|_| {
                    factory.GetImage(size, SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK)
                })
                .ok()?;

            let mut bm = BITMAP::default();
            let got_obj = GetObjectW(
                HGDIOBJ(hbitmap.0),
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bm as *mut _ as *mut _),
            );
            if got_obj == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0 {
                let _ = DeleteObject(HGDIOBJ(hbitmap.0));
                return None;
            }

            let w = bm.bmWidth as u32;
            let h = bm.bmHeight as u32;
            let mut bmi = BITMAPINFO::default();
            bmi.bmiHeader = BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: bm.bmWidth,
                biHeight: -bm.bmHeight, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            };

            let mut bgra = vec![0u8; (w as usize) * (h as usize) * 4];
            let hdc = CreateCompatibleDC(None);
            let lines = GetDIBits(
                hdc,
                hbitmap,
                0,
                h,
                Some(bgra.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            let _ = DeleteDC(hdc);
            let _ = DeleteObject(HGDIOBJ(hbitmap.0));

            if lines == 0 {
                return None;
            }

            let mut rgb_buf = Vec::with_capacity((w as usize) * (h as usize) * 3);
            for chunk in bgra.chunks_exact(4) {
                rgb_buf.push(chunk[2]); // R
                rgb_buf.push(chunk[1]); // G
                rgb_buf.push(chunk[0]); // B
            }
            let rgb = image::RgbImage::from_raw(w, h, rgb_buf)?;
            gerar_miniatura_rgb(&rgb, max_lado)
        })();

        if should_uninit {
            CoUninitialize();
        }
        res
    }
}

#[cfg(not(windows))]
fn tentar_miniatura_windows_shell(_p: &Path, _max_lado: u32) -> Option<(String, Vec<u8>)> {
    None
}

/// Tenta localizar uma miniatura JPEG já existente (ex: `_miniaturas/<stem>.jpg` ou bolsinha `<stem>.jpeg`)
/// para evitar decodificar centenas de MB via rede quando a miniatura já existe no diretório.
fn tentar_miniatura_existente(p: &Path, max_lado: u32) -> Option<(String, Vec<u8>)> {
    let parent = p.parent()?;
    let stem = p.file_stem()?.to_str()?;
    let candidatos = [
        parent.join("_miniaturas").join(format!("{stem}.jpg")),
        parent.join("BOLSINHAS").join("_miniaturas").join(format!("{stem}.jpg")),
        parent.join("BOLSINHAS").join(format!("{stem}.jpeg")),
        parent.join("BOLSINHAS").join(format!("{stem}.jpg")),
    ];
    for cand in candidatos {
        if cand.is_file() {
            if let Ok(img) = image::open(&cand) {
                let rgb = img.to_rgb8();
                if let Some(res) = gerar_miniatura_rgb(&rgb, max_lado) {
                    return Some(res);
                }
            }
        }
    }
    None
}

/// Extrai metadados técnicos (px, DPI, cm, modo de cor, ICC) e miniatura leve com cache persistente em SSD + RAM.
pub fn inspecionar_imagem(caminho: &str) -> Result<ImagemPreviewInfo, String> {
    inspecionar_imagem_com_geracao(caminho, None, None, None)
}

/// Versão com cancelamento cooperativo por geração e metadados opcionais (evita fs::metadata na rede Z:\).
pub fn inspecionar_imagem_com_geracao(
    caminho: &str,
    geracao: Option<u64>,
    tamanho_opt: Option<u64>,
    mtime_opt: Option<i64>,
) -> Result<ImagemPreviewInfo, String> {
    if geracao_obsoleta(geracao) {
        return Err("Requisição cancelada (pasta alterada).".to_string());
    }

    let p = Path::new(caminho);
    let ext = p
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    let (tamanho, mtime_ms) = if let (Some(sz), Some(mt)) = (tamanho_opt, mtime_opt) {
        (sz, mt.max(0) as u64)
    } else {
        if !p.is_file() {
            return Err("Arquivo não encontrado.".to_string());
        }
        let meta = fs::metadata(p).map_err(|e| format!("Erro ao ler metadados: {e}"))?;
        let sz = meta.len();
        let mt = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        (sz, mt)
    };

    let cache_key = thumb_cache_key(caminho, tamanho, mtime_ms);

    // 1. Verifica cache em memória (retorno instantâneo — ZERO I/O de rede)
    {
        let cache = get_preview_cache().lock().unwrap();
        if let Some((c_sz, c_mt, info)) = cache.get(caminho) {
            if *c_sz == tamanho && *c_mt == mtime_ms {
                return Ok(info.clone());
            }
        }
    }

    // 2. Verifica cache persistente no SSD local (zero leitura na rede Z:\ e zero base64)
    if let Some(info_disco) = tentar_ler_cache_disco(&cache_key) {
        let mut cache = get_preview_cache().lock().unwrap();
        if cache.len() > 800 {
            cache.clear();
        }
        cache.insert(caminho.to_string(), (tamanho, mtime_ms, info_disco.clone()));
        return Ok(info_disco);
    }

    if geracao_obsoleta(geracao) {
        return Err("Requisição cancelada (pasta alterada).".to_string());
    }

    // 3. TIFF: leitura rápida de cabeçalho + 8BIM embutido -> 2º IFD reduzido -> _miniaturas -> Windows Shell Cache -> fallback decodificação
    if ext == "tif" || ext == "tiff" {
        let file = File::open(p).map_err(|e| format!("Erro ao abrir TIFF: {e}"))?;
        let mut decoder = Decoder::new(BufReader::with_capacity(256 * 1024, file))
            .map_err(|e| format!("Cabeçalho TIFF inválido: {e}"))?
            .with_limits(Limits::unlimited());

        let (w, h) = decoder
            .dimensions()
            .map_err(|e| format!("Erro ao ler dimensões: {e}"))?;

        let mut dpi_x = DPI_FALLBACK;
        let mut dpi_y = DPI_FALLBACK;
        let unit = decoder.get_tag_u32(Tag::ResolutionUnit).unwrap_or(2);
        if let Some(mut x) = read_tiff_rational(&mut decoder, Tag::XResolution) {
            if unit == 3 {
                x *= 2.54;
            }
            if x > 0.0 {
                dpi_x = x;
            }
        }
        if let Some(mut y) = read_tiff_rational(&mut decoder, Tag::YResolution) {
            if unit == 3 {
                y *= 2.54;
            }
            if y > 0.0 {
                dpi_y = y;
            }
        } else {
            dpi_y = dpi_x;
        }

        let tem_icc = decoder
            .get_tag_u8_vec(Tag::Unknown(34675))
            .map(|v| !v.is_empty())
            .unwrap_or(false);
        let modo_cor = decoder
            .colortype()
            .map(|c| format!("{c:?}"))
            .unwrap_or_else(|_| "RGB".to_string());

        // Camada ultra-rápida 1: miniatura JPEG embutida pelo Photoshop/Corel na Tag 34377 (8BIM)
        let mut thumb_rapida = decoder
            .get_tag_u8_vec(Tag::Unknown(34377))
            .ok()
            .and_then(|bytes| extrair_miniatura_photoshop_8bim(&bytes, 280));

        // Camada ultra-rápida 2: segundo IFD reduzido (TIFFs multi-página / piramidais)
        if thumb_rapida.is_none() && decoder.more_images() {
            if decoder.next_image().is_ok() {
                if let Ok((sw, sh)) = decoder.dimensions() {
                    if sw > 0 && sh > 0 && sw <= 1600 && sh <= 1600 {
                        if let Ok(tiff::decoder::DecodingResult::U8(buf)) = decoder.read_image() {
                            if let Ok(ct) = decoder.colortype() {
                                let rgb_opt = match ct {
                                    tiff::ColorType::RGB(8) => image::RgbImage::from_raw(sw, sh, buf),
                                    tiff::ColorType::RGBA(8) => {
                                        image::RgbaImage::from_raw(sw, sh, buf)
                                            .map(|rgba| image::DynamicImage::ImageRgba8(rgba).to_rgb8())
                                    }
                                    _ => None,
                                };
                                if let Some(rgb) = rgb_opt {
                                    thumb_rapida = gerar_miniatura_rgb(&rgb, 280);
                                }
                            }
                        }
                    }
                }
            }
        }

        drop(decoder);

        let (miniatura_data_url, jpg_bytes_opt) = if let Some((url, bytes)) = thumb_rapida {
            (Some(url), Some(bytes))
        } else if let Some((url, bytes)) = tentar_miniatura_existente(p, 280) {
            (Some(url), Some(bytes))
        } else if let Some((url, bytes)) = tentar_miniatura_windows_shell(p, 280) {
            (Some(url), Some(bytes))
        } else if tamanho <= 450 * 1024 * 1024 {
            // Semáforo estrito: apenas 1 decodificação pesada por vez, com checagem de cancelamento
            if geracao_obsoleta(geracao) {
                return Err("Requisição cancelada (pasta alterada).".to_string());
            }
            let _guard = get_heavy_decode_lock().lock().unwrap();
            if geracao_obsoleta(geracao) {
                return Err("Requisição cancelada (pasta alterada).".to_string());
            }
            if let Ok(loaded) = crate::core::imaging::load_image_with_meta(p, DPI_FALLBACK) {
                let rgb = loaded.image.to_rgb8();
                drop(loaded); // libera a imagem TIFF gigante original imediatamente
                let thumb_res = gerar_miniatura_rgb(&rgb, 280);
                drop(rgb); // libera a matriz RGB da RAM imediatamente
                if let Some((url, bytes)) = thumb_res {
                    (Some(url), Some(bytes))
                } else {
                    (None, None)
                }
            } else {
                (None, None)
            }
        } else {
            (None, None)
        };

        let mut info = ImagemPreviewInfo {
            largura_px: w,
            altura_px: h,
            dpi_x: (dpi_x * 10.0).round() / 10.0,
            dpi_y: (dpi_y * 10.0).round() / 10.0,
            largura_cm: px_to_cm(w, dpi_x),
            altura_cm: px_to_cm(h, dpi_y),
            modo_cor,
            tem_icc,
            miniatura_data_url,
        };

        if let Some(ref bytes) = jpg_bytes_opt {
            salvar_em_cache_disco(&cache_key, &info, bytes);
            // Após gravar no SSD local, entrega URL curta pcpthumb:// (economia de 95% de RAM no WebView)
            info.miniatura_data_url = Some(thumb_protocol_url(&cache_key));
        }

        let mut cache = get_preview_cache().lock().unwrap();
        if cache.len() > 800 {
            cache.clear();
        }
        cache.insert(caminho.to_string(), (tamanho, mtime_ms, info.clone()));
        return Ok(info);
    }

    // 4. JPEG / PNG / etc.: leitura rápida de dimensões + Windows Shell Cache (se arquivo grande) ou decodificação direta
    let (miniatura_data_url, jpg_bytes_opt, w, h, modo_cor) =
        if tamanho > 3 * 1024 * 1024 {
            if let Some((url, bytes)) = tentar_miniatura_windows_shell(p, 280) {
                let (w, h) = image::image_dimensions(p).unwrap_or((0, 0));
                (Some(url), Some(bytes), w, h, "Rgb8".to_string())
            } else {
                let dyn_img = image::open(p).map_err(|e| format!("Não foi possível ler imagem: {e}"))?;
                let (w, h) = dyn_img.dimensions();
                let modo_cor = format!("{:?}", dyn_img.color());
                let rgb = dyn_img.to_rgb8();
                drop(dyn_img);
                let res = gerar_miniatura_rgb(&rgb, 280);
                drop(rgb);
                match res {
                    Some((u, b)) => (Some(u), Some(b), w, h, modo_cor),
                    None => (None, None, w, h, modo_cor),
                }
            }
        } else {
            let dyn_img = image::open(p).map_err(|e| format!("Não foi possível ler imagem: {e}"))?;
            let (w, h) = dyn_img.dimensions();
            let modo_cor = format!("{:?}", dyn_img.color());
            let rgb = dyn_img.to_rgb8();
            drop(dyn_img);
            let res = gerar_miniatura_rgb(&rgb, 280);
            drop(rgb);
            match res {
                Some((u, b)) => (Some(u), Some(b), w, h, modo_cor),
                None => (None, None, w, h, modo_cor),
            }
        };

    let mut info = ImagemPreviewInfo {
        largura_px: w,
        altura_px: h,
        dpi_x: 72.0,
        dpi_y: 72.0,
        largura_cm: px_to_cm(w, 72.0),
        altura_cm: px_to_cm(h, 72.0),
        modo_cor,
        tem_icc: false,
        miniatura_data_url,
    };

    if let Some(ref bytes) = jpg_bytes_opt {
        salvar_em_cache_disco(&cache_key, &info, bytes);
        info.miniatura_data_url = Some(thumb_protocol_url(&cache_key));
    }

    let mut cache = get_preview_cache().lock().unwrap();
    if cache.len() > 800 {
        cache.clear();
    }
    cache.insert(caminho.to_string(), (tamanho, mtime_ms, info.clone()));
    Ok(info)
}

