use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::net::UdpSocket;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

const MAX_MSGS: usize = 4000;
const MAX_CHATS: usize = 300;
const MAX_SEEN_IDS: usize = 2000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZapChat {
    pub jid: String,
    pub nome: String,
    pub eh_grupo: bool,
    #[serde(default)]
    pub ultima_msg: String,
    #[serde(default)]
    pub ultima_hora: String,
    #[serde(default)]
    pub ultima_ts: i64,
    #[serde(default)]
    pub nao_lidas: usize,
    #[serde(default)]
    pub fixado: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZapMensagem {
    pub id: String,
    #[serde(default)]
    pub chat_jid: String,
    pub hora: String,
    #[serde(default)]
    pub timestamp_ms: i64,
    pub grupo: String,
    pub autor: String,
    pub texto: String,
    pub tipo_midia: String,
    #[serde(default)]
    pub from_me: bool,
    #[serde(default)]
    pub eh_grupo: bool,
    #[serde(default = "default_status_ok")]
    pub status: String,
    #[serde(default)]
    pub reply_to_id: Option<String>,
    #[serde(default)]
    pub reply_preview: Option<String>,
}

fn default_status_ok() -> String {
    "ok".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZapStatus {
    pub rodando: bool,
    pub porta: u16,
    pub link_webhook: String,
    pub total_mensagens: usize,
    pub total_grupos: usize,
    pub total_chats: usize,
    pub total_nao_lidas: usize,
    pub ultima_mensagem_hora: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct ZapPersistState {
    #[serde(default)]
    chats: Vec<ZapChat>,
    #[serde(default)]
    mensagens: Vec<ZapMensagem>,
}

pub fn ip_local() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

/// Normaliza telefone brasileiro ou JID para um JID válido do WhatsApp.
pub fn normalizar_jid(entrada: &str) -> Result<String, String> {
    let limpo = entrada.trim();
    if limpo.is_empty() {
        return Err("Informe um número de telefone ou JID.".to_string());
    }
    if limpo.contains('@') {
        return Ok(limpo.to_string());
    }
    let digitos: String = limpo.chars().filter(|c| c.is_ascii_digit()).collect();
    if digitos.len() < 10 {
        return Err("Número muito curto. Informe DDD + número (ex.: 11999998888).".to_string());
    }
    let completo = if digitos.len() <= 11 && !digitos.starts_with("55") {
        format!("55{digitos}")
    } else {
        digitos
    };
    Ok(format!("{completo}@s.whatsapp.net"))
}

pub fn formatar_jid_legivel(jid: &str) -> String {
    let base = jid.split('@').next().unwrap_or(jid);
    if base.starts_with("55") && (base.len() == 12 || base.len() == 13) {
        let ddd = &base[2..4];
        let num = &base[4..];
        if num.len() == 9 {
            return format!("({ddd}) {}-{}", &num[..5], &num[5..]);
        } else if num.len() == 8 {
            return format!("({ddd}) {}-{}", &num[..4], &num[4..]);
        }
    }
    base.to_string()
}

struct ZapInner {
    token: Option<String>,
    app: AppHandle,
    state_path: Option<PathBuf>,
    historico: Arc<Mutex<VecDeque<ZapMensagem>>>,
    chats: Arc<Mutex<HashMap<String, ZapChat>>>,
    vistos: Arc<Mutex<HashSet<String>>>,
    ultima_hora: Arc<Mutex<Option<String>>>,
}

pub struct ZapService {
    state_path: Option<PathBuf>,
    running: Mutex<Option<(u16, watch::Sender<bool>)>>,
    historico: Arc<Mutex<VecDeque<ZapMensagem>>>,
    chats: Arc<Mutex<HashMap<String, ZapChat>>>,
    vistos: Arc<Mutex<HashSet<String>>>,
    ultima_hora: Arc<Mutex<Option<String>>>,
}

fn persistir_estado(
    path_opt: &Option<PathBuf>,
    chats: &Arc<Mutex<HashMap<String, ZapChat>>>,
    historico: &Arc<Mutex<VecDeque<ZapMensagem>>>,
) {
    let Some(path) = path_opt else { return };
    let mut chats_vec: Vec<ZapChat> = chats.lock().unwrap().values().cloned().collect();
    chats_vec.sort_by(|a, b| b.fixado.cmp(&a.fixado).then_with(|| b.ultima_ts.cmp(&a.ultima_ts)));
    if chats_vec.len() > MAX_CHATS {
        chats_vec.truncate(MAX_CHATS);
    }
    let msgs_vec: Vec<ZapMensagem> = historico.lock().unwrap().iter().cloned().collect();

    let payload = ZapPersistState {
        chats: chats_vec,
        mensagens: msgs_vec,
    };

    if let Ok(json) = serde_json::to_string(&payload) {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, json).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}

fn ordenar_chats(map: &HashMap<String, ZapChat>) -> Vec<ZapChat> {
    let mut lista: Vec<ZapChat> = map.values().cloned().collect();
    lista.sort_by(|a, b| {
        b.fixado
            .cmp(&a.fixado)
            .then_with(|| b.ultima_ts.cmp(&a.ultima_ts))
            .then_with(|| a.nome.to_lowercase().cmp(&b.nome.to_lowercase()))
    });
    lista
}

fn registrar_mensagem_interno(
    app: &AppHandle,
    state_path: &Option<PathBuf>,
    chats_arc: &Arc<Mutex<HashMap<String, ZapChat>>>,
    historico_arc: &Arc<Mutex<VecDeque<ZapMensagem>>>,
    vistos_arc: &Arc<Mutex<HashSet<String>>>,
    ultima_hora_arc: &Arc<Mutex<Option<String>>>,
    msg: ZapMensagem,
) -> bool {
    if !msg.id.is_empty() {
        let mut vistos = vistos_arc.lock().unwrap();
        if vistos.contains(&msg.id) {
            return false;
        }
        if vistos.len() >= MAX_SEEN_IDS {
            vistos.clear();
        }
        vistos.insert(msg.id.clone());
    }

    {
        let mut h = historico_arc.lock().unwrap();
        if h.len() >= MAX_MSGS {
            h.pop_front();
        }
        h.push_back(msg.clone());
        *ultima_hora_arc.lock().unwrap() = Some(msg.hora.clone());
    }

    let chats_ordenados = {
        let mut cmap = chats_arc.lock().unwrap();
        let entry = cmap.entry(msg.chat_jid.clone()).or_insert_with(|| ZapChat {
            jid: msg.chat_jid.clone(),
            nome: if msg.grupo.trim().is_empty() {
                formatar_jid_legivel(&msg.chat_jid)
            } else {
                msg.grupo.clone()
            },
            eh_grupo: msg.eh_grupo,
            ultima_msg: String::new(),
            ultima_hora: String::new(),
            ultima_ts: 0,
            nao_lidas: 0,
            fixado: false,
        });

        // Atualiza nome caso antes estivesse só o número/JID e agora chegou nome real
        if !msg.grupo.trim().is_empty()
            && !msg.grupo.contains('@')
            && (entry.nome.contains('@')
                || entry.nome == formatar_jid_legivel(&entry.jid)
                || entry.nome == "Grupo Desconhecido"
                || entry.nome == "Contato")
        {
            entry.nome = msg.grupo.clone();
        }
        entry.eh_grupo = msg.eh_grupo;
        entry.ultima_msg = if msg.from_me {
            format!("Você: {}", msg.texto)
        } else if msg.eh_grupo {
            format!("{}: {}", msg.autor, msg.texto)
        } else {
            msg.texto.clone()
        };
        entry.ultima_hora = msg.hora.clone();
        entry.ultima_ts = msg.timestamp_ms;
        if !msg.from_me {
            entry.nao_lidas = entry.nao_lidas.saturating_add(1);
        }
        ordenar_chats(&cmap)
    };

    persistir_estado(state_path, chats_arc, historico_arc);

    let _ = app.emit("whatsapp-mensagem", msg);
    let _ = app.emit("whatsapp-chats", chats_ordenados);
    true
}

impl ZapService {
    pub fn with_storage(dados_dir: PathBuf) -> Self {
        let state_path = dados_dir.join("whatsapp_state.json");
        let mut historico = VecDeque::with_capacity(MAX_MSGS);
        let mut chats = HashMap::new();
        let mut vistos = HashSet::with_capacity(MAX_SEEN_IDS);
        let mut ultima_hora = None;

        if let Ok(raw) = fs::read_to_string(&state_path) {
            if let Ok(saved) = serde_json::from_str::<ZapPersistState>(&raw) {
                for c in saved.chats {
                    chats.insert(c.jid.clone(), c);
                }
                for m in saved.mensagens {
                    if !m.id.is_empty() {
                        vistos.insert(m.id.clone());
                    }
                    ultima_hora = Some(m.hora.clone());
                    historico.push_back(m);
                }
            }
        }

        Self {
            state_path: Some(state_path),
            running: Mutex::new(None),
            historico: Arc::new(Mutex::new(historico)),
            chats: Arc::new(Mutex::new(chats)),
            vistos: Arc::new(Mutex::new(vistos)),
            ultima_hora: Arc::new(Mutex::new(ultima_hora)),
        }
    }

    pub fn build_status(&self, rodando: bool, porta: u16) -> ZapStatus {
        let total_mensagens = self.historico.lock().unwrap().len();
        let (total_chats, total_grupos, total_nao_lidas) = {
            let cmap = self.chats.lock().unwrap();
            let tc = cmap.len();
            let tg = cmap.values().filter(|c| c.eh_grupo).count();
            let tnl = cmap.values().map(|c| c.nao_lidas).sum();
            (tc, tg, tnl)
        };
        let ultima_mensagem_hora = self.ultima_hora.lock().unwrap().clone();

        let link_webhook = if rodando {
            format!("http://{}:{}/webhook", ip_local(), porta)
        } else {
            String::new()
        };

        ZapStatus {
            rodando,
            porta,
            link_webhook,
            total_mensagens,
            total_grupos,
            total_chats,
            total_nao_lidas,
            ultima_mensagem_hora,
        }
    }

    pub async fn start(
        &self,
        app: AppHandle,
        porta: u16,
        token: Option<String>,
    ) -> Result<ZapStatus, String> {
        {
            let guard = self.running.lock().unwrap();
            if let Some((p, _)) = *guard {
                return Ok(self.build_status(true, p));
            }
        }

        let listener = tokio::net::TcpListener::bind(("0.0.0.0", porta))
            .await
            .map_err(|e| {
                format!(
                    "Não foi possível ligar na porta {porta}: {e}. A porta está em uso por outro processo?"
                )
            })?;

        let (stop_tx, mut stop_rx) = watch::channel(false);

        let inner = Arc::new(ZapInner {
            token: token.filter(|t| !t.trim().is_empty()),
            app: app.clone(),
            state_path: self.state_path.clone(),
            historico: self.historico.clone(),
            chats: self.chats.clone(),
            vistos: self.vistos.clone(),
            ultima_hora: self.ultima_hora.clone(),
        });

        let router = Router::new()
            .route("/", get(|| async { "PCP Central // WhatsApp Live Hook Ativo" }))
            .route("/webhook", post(handle_webhook))
            .with_state(inner);

        tokio::spawn(async move {
            let _ = axum::serve(listener, router)
                .with_graceful_shutdown(async move {
                    let _ = stop_rx.changed().await;
                })
                .await;
        });

        *self.running.lock().unwrap() = Some((porta, stop_tx));
        let status = self.build_status(true, porta);
        let _ = app.emit("whatsapp-status", status.clone());
        Ok(status)
    }

    pub fn stop(&self, app: &AppHandle) -> ZapStatus {
        if let Some((_, stop_tx)) = self.running.lock().unwrap().take() {
            let _ = stop_tx.send(true);
        }
        let status = self.build_status(false, 0);
        let _ = app.emit("whatsapp-status", status.clone());
        status
    }

    pub fn status(&self) -> ZapStatus {
        let guard = self.running.lock().unwrap();
        if let Some((porta, _)) = *guard {
            self.build_status(true, porta)
        } else {
            self.build_status(false, 0)
        }
    }

    pub fn historico(&self) -> Vec<ZapMensagem> {
        self.historico.lock().unwrap().iter().cloned().collect()
    }

    pub fn listar_chats(&self) -> Vec<ZapChat> {
        let cmap = self.chats.lock().unwrap();
        ordenar_chats(&cmap)
    }

    pub fn marcar_lido(&self, app: &AppHandle, chat_jid: &str) -> Vec<ZapChat> {
        let lista = {
            let mut cmap = self.chats.lock().unwrap();
            if let Some(c) = cmap.get_mut(chat_jid) {
                c.nao_lidas = 0;
            }
            ordenar_chats(&cmap)
        };
        persistir_estado(&self.state_path, &self.chats, &self.historico);
        let _ = app.emit("whatsapp-chats", lista.clone());
        lista
    }

    pub fn alternar_fixado(&self, app: &AppHandle, chat_jid: &str) -> Vec<ZapChat> {
        let lista = {
            let mut cmap = self.chats.lock().unwrap();
            if let Some(c) = cmap.get_mut(chat_jid) {
                c.fixado = !c.fixado;
            }
            ordenar_chats(&cmap)
        };
        persistir_estado(&self.state_path, &self.chats, &self.historico);
        let _ = app.emit("whatsapp-chats", lista.clone());
        lista
    }

    pub fn iniciar_conversa(
        &self,
        app: &AppHandle,
        telefone_ou_jid: &str,
        nome_opt: Option<String>,
    ) -> Result<ZapChat, String> {
        let jid = normalizar_jid(telefone_ou_jid)?;
        let eh_grupo = jid.ends_with("@g.us");
        let nome = nome_opt
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| formatar_jid_legivel(&jid));

        let now_ms = Local::now().timestamp_millis();
        let (chat, lista) = {
            let mut cmap = self.chats.lock().unwrap();
            let entry = cmap.entry(jid.clone()).or_insert_with(|| ZapChat {
                jid: jid.clone(),
                nome: nome.clone(),
                eh_grupo,
                ultima_msg: String::new(),
                ultima_hora: Local::now().format("%H:%M").to_string(),
                ultima_ts: now_ms,
                nao_lidas: 0,
                fixado: false,
            });
            if !nome.is_empty() && entry.nome == formatar_jid_legivel(&jid) {
                entry.nome = nome;
            }
            if entry.ultima_ts == 0 {
                entry.ultima_ts = now_ms;
            }
            let c = entry.clone();
            (c, ordenar_chats(&cmap))
        };

        persistir_estado(&self.state_path, &self.chats, &self.historico);
        let _ = app.emit("whatsapp-chats", lista);
        Ok(chat)
    }

    pub fn mesclar_chats_sincronizados(&self, app: &AppHandle, novos: Vec<ZapChat>) -> Vec<ZapChat> {
        let lista = {
            let mut cmap = self.chats.lock().unwrap();
            for nc in novos {
                if nc.jid.is_empty() || nc.jid == "status@broadcast" {
                    continue;
                }
                cmap.entry(nc.jid.clone())
                    .and_modify(|existing| {
                        if !nc.nome.trim().is_empty() && !nc.nome.contains('@') {
                            existing.nome = nc.nome.clone();
                        }
                        existing.eh_grupo = nc.eh_grupo;
                    })
                    .or_insert(nc);
            }
            ordenar_chats(&cmap)
        };
        persistir_estado(&self.state_path, &self.chats, &self.historico);
        let _ = app.emit("whatsapp-chats", lista.clone());
        lista
    }

    pub fn registrar_enviada(&self, app: &AppHandle, msg: ZapMensagem) -> ZapMensagem {
        registrar_mensagem_interno(
            app,
            &self.state_path,
            &self.chats,
            &self.historico,
            &self.vistos,
            &self.ultima_hora,
            msg.clone(),
        );
        msg
    }

    pub fn limpar_historico(&self, app: &AppHandle) {
        self.historico.lock().unwrap().clear();
        self.chats.lock().unwrap().clear();
        self.vistos.lock().unwrap().clear();
        *self.ultima_hora.lock().unwrap() = None;
        persistir_estado(&self.state_path, &self.chats, &self.historico);
        let _ = app.emit("whatsapp-chats", Vec::<ZapChat>::new());
    }

    pub fn injetar_teste(&self, app: &AppHandle) -> ZapMensagem {
        let hora = Local::now().format("%H:%M:%S").to_string();
        let now_ms = Local::now().timestamp_millis();
        let id = format!("test_{now_ms}");
        let msg = ZapMensagem {
            id,
            chat_jid: "120363000000000000@g.us".to_string(),
            hora,
            timestamp_ms: now_ms,
            grupo: "Estamparia - PCP Central (Teste)".to_string(),
            autor: "Operador Simulado".to_string(),
            texto: "PEDIDO #10492 - 15 un Bolsinha Estampada Concluída! Arte conferida.".to_string(),
            tipo_midia: "texto".to_string(),
            from_me: false,
            eh_grupo: true,
            status: "ok".to_string(),
            reply_to_id: None,
            reply_preview: None,
        };

        registrar_mensagem_interno(
            app,
            &self.state_path,
            &self.chats,
            &self.historico,
            &self.vistos,
            &self.ultima_hora,
            msg.clone(),
        );
        msg
    }
}

fn extrair_texto_e_midia(msg: &Value, info: &Value) -> (String, String) {
    if let Some(conv) = msg.get("conversation").and_then(|v| v.as_str()) {
        (conv.to_string(), "texto".to_string())
    } else if let Some(ext) = msg
        .get("extendedTextMessage")
        .and_then(|e| e.get("text"))
        .and_then(|v| v.as_str())
    {
        (ext.to_string(), "texto".to_string())
    } else if let Some(img) = msg.get("imageMessage") {
        let caption = img.get("caption").and_then(|v| v.as_str()).unwrap_or("");
        if caption.is_empty() {
            ("[FOTO]".to_string(), "imagem".to_string())
        } else {
            (format!("[FOTO] {caption}"), "imagem".to_string())
        }
    } else if let Some(doc) = msg.get("documentMessage") {
        let title = doc
            .get("title")
            .or_else(|| doc.get("fileName"))
            .and_then(|v| v.as_str())
            .unwrap_or("documento");
        let caption = doc.get("caption").and_then(|v| v.as_str()).unwrap_or("");
        if caption.is_empty() {
            (format!("[DOC: {title}]"), "documento".to_string())
        } else {
            (format!("[DOC: {title}] {caption}"), "documento".to_string())
        }
    } else if msg.get("audioMessage").is_some() {
        ("[ÁUDIO]".to_string(), "audio".to_string())
    } else if msg.get("videoMessage").is_some() {
        let caption = msg
            .get("videoMessage")
            .and_then(|v| v.get("caption"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if caption.is_empty() {
            ("[VÍDEO]".to_string(), "video".to_string())
        } else {
            (format!("[VÍDEO] {caption}"), "video".to_string())
        }
    } else if msg.get("stickerMessage").is_some() {
        ("[STICKER]".to_string(), "sticker".to_string())
    } else {
        let media = info
            .get("MediaType")
            .and_then(|v| v.as_str())
            .or_else(|| info.get("Type").and_then(|v| v.as_str()))
            .unwrap_or("mídia");
        (format!("[{media}]"), "mídia".to_string())
    }
}

fn extrair_reply_preview(msg: &Value) -> (Option<String>, Option<String>) {
    let ctx = msg
        .get("extendedTextMessage")
        .or_else(|| msg.get("imageMessage"))
        .or_else(|| msg.get("documentMessage"))
        .and_then(|m| m.get("contextInfo"));

    let Some(ctx) = ctx else {
        return (None, None);
    };

    let stanza_id = ctx
        .get("stanzaId")
        .or_else(|| ctx.get("stanzaID"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let quoted = ctx.get("quotedMessage");
    let preview = quoted.and_then(|q| {
        q.get("conversation")
            .and_then(|v| v.as_str())
            .or_else(|| {
                q.get("extendedTextMessage")
                    .and_then(|e| e.get("text"))
                    .and_then(|v| v.as_str())
            })
            .or_else(|| q.get("imageMessage").map(|_| "[FOTO]"))
            .or_else(|| q.get("documentMessage").map(|_| "[DOCUMENTO]"))
            .map(|s| s.chars().take(90).collect::<String>())
    });

    (stanza_id, preview)
}

async fn handle_webhook(
    State(inner): State<Arc<ZapInner>>,
    Json(evento): Json<Value>,
) -> StatusCode {
    // Validação de Token de Autenticação se configurado
    if let Some(ref esperado) = inner.token {
        let recebido = evento
            .get("instanceToken")
            .or_else(|| evento.get("token"))
            .or_else(|| evento.get("apikey"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if recebido != esperado {
            return StatusCode::FORBIDDEN;
        }
    }

    // Suporta 'Message' (Evolution Go) ou 'messages.upsert' / 'messages' (Evolution API v2)
    let event_name = evento
        .get("event")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !event_name.eq_ignore_ascii_case("Message")
        && !event_name.eq_ignore_ascii_case("messages.upsert")
        && !event_name.eq_ignore_ascii_case("messages")
    {
        return StatusCode::OK;
    }

    let data = evento.get("data").unwrap_or(&evento);
    let info = data.get("Info").unwrap_or(&Value::Null);
    let key = data.get("key").unwrap_or(&Value::Null);

    // Extrai chat_jid (pessoa ou grupo)
    let chat_jid = info
        .get("Chat")
        .and_then(|v| v.as_str())
        .or_else(|| key.get("remoteJid").and_then(|v| v.as_str()))
        .unwrap_or("")
        .to_string();

    if chat_jid.is_empty() || chat_jid == "status@broadcast" {
        return StatusCode::OK;
    }

    let eh_grupo = info
        .get("IsGroup")
        .and_then(|v| v.as_bool())
        .unwrap_or_else(|| chat_jid.ends_with("@g.us"));

    let from_me = info
        .get("IsFromMe")
        .and_then(|v| v.as_bool())
        .unwrap_or_else(|| key.get("fromMe").and_then(|v| v.as_bool()).unwrap_or(false));

    let id_msg = info
        .get("Id")
        .or_else(|| info.get("ID"))
        .and_then(|v| v.as_str())
        .or_else(|| key.get("id").and_then(|v| v.as_str()))
        .unwrap_or("")
        .to_string();

    let msg = data
        .get("Message")
        .or_else(|| data.get("message"))
        .unwrap_or(&Value::Null);

    // Ignora mensagens de protocolo/reação sem conteúdo visível
    if msg.get("protocolMessage").is_some() && msg.get("conversation").is_none() {
        return StatusCode::OK;
    }

    let (texto, tipo_midia) = extrair_texto_e_midia(msg, info);
    let (reply_to_id, reply_preview) = extrair_reply_preview(msg);

    // Nome do Autor
    let autor = if from_me {
        "Você".to_string()
    } else {
        info.get("PushName")
            .and_then(|v| v.as_str())
            .or_else(|| data.get("pushName").and_then(|v| v.as_str()))
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| formatar_jid_legivel(&chat_jid))
    };

    // Nome do Chat (para grupos usa groupData.Name; para privado usa PushName ou telefone formatado)
    let nome_chat = if eh_grupo {
        data.get("groupData")
            .and_then(|g| g.get("Name"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| formatar_jid_legivel(&chat_jid))
    } else if !from_me {
        autor.clone()
    } else {
        formatar_jid_legivel(&chat_jid)
    };

    let hora = if let Some(ts_str) = info.get("Timestamp").and_then(|v| v.as_str()) {
        ts_str.get(11..19).unwrap_or(ts_str).to_string()
    } else {
        Local::now().format("%H:%M:%S").to_string()
    };

    let now_ms = Local::now().timestamp_millis();
    let item = ZapMensagem {
        id: if id_msg.is_empty() {
            format!("gen_{now_ms}")
        } else {
            id_msg
        },
        chat_jid,
        hora,
        timestamp_ms: now_ms,
        grupo: nome_chat,
        autor,
        texto,
        tipo_midia,
        from_me,
        eh_grupo,
        status: "ok".to_string(),
        reply_to_id,
        reply_preview,
    };

    registrar_mensagem_interno(
        &inner.app,
        &inner.state_path,
        &inner.chats,
        &inner.historico,
        &inner.vistos,
        &inner.ultima_hora,
        item,
    );

    StatusCode::OK
}
