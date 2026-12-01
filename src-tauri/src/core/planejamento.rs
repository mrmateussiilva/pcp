use chrono::Local;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

// ============================================================================
// Cadastros: Impressoras e Tecidos
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModoVelocidade {
    pub id: String,
    pub nome: String,
    pub metros_hora: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Impressora {
    pub id: String,
    pub nome: String,
    pub letra: String,
    pub largura_max_cm: f64,
    pub modos: Vec<ModoVelocidade>,
    #[serde(default = "default_true")]
    pub ativa: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tecido {
    pub id: String,
    pub nome: String,
    pub largura_util_cm: f64,
    pub metros_por_rolo: f64,
    #[serde(default)]
    pub encolhimento_pct: f64,
    #[serde(default = "default_vel_calandra")]
    pub velocidade_calandra_m_min: f64,
    #[serde(default)]
    pub observacao: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlanejamentoCadastros {
    #[serde(default = "default_impressoras")]
    pub impressoras: Vec<Impressora>,
    #[serde(default = "default_tecidos")]
    pub tecidos: Vec<Tecido>,
}

fn default_true() -> bool {
    true
}

fn default_vel_calandra() -> f64 {
    2.0
}

fn default_margem() -> f64 {
    2.0
}

fn default_hora_inicio() -> String {
    "08:00".to_string()
}

pub fn default_impressoras() -> Vec<Impressora> {
    vec![
        Impressora {
            id: "imp-tex".to_string(),
            nome: "TEX".to_string(),
            letra: "T".to_string(),
            largura_max_cm: 180.0,
            modos: vec![
                ModoVelocidade {
                    id: "tex-prod".to_string(),
                    nome: "Produção".to_string(),
                    metros_hora: 50.0,
                },
                ModoVelocidade {
                    id: "tex-qual".to_string(),
                    nome: "Qualidade".to_string(),
                    metros_hora: 30.0,
                },
            ],
            ativa: true,
        },
        Impressora {
            id: "imp-aps".to_string(),
            nome: "APS".to_string(),
            letra: "A".to_string(),
            largura_max_cm: 180.0,
            modos: vec![
                ModoVelocidade {
                    id: "aps-prod".to_string(),
                    nome: "Produção".to_string(),
                    metros_hora: 38.0,
                },
                ModoVelocidade {
                    id: "aps-qual".to_string(),
                    nome: "Qualidade".to_string(),
                    metros_hora: 24.0,
                },
            ],
            ativa: true,
        },
    ]
}

pub fn default_tecidos() -> Vec<Tecido> {
    vec![
        Tecido {
            id: "tec-cordoba".to_string(),
            nome: "Córdoba".to_string(),
            largura_util_cm: 160.0,
            metros_por_rolo: 100.0,
            encolhimento_pct: 0.0,
            velocidade_calandra_m_min: 2.0,
            observacao: String::new(),
        },
        Tecido {
            id: "tec-tactel".to_string(),
            nome: "Tactel".to_string(),
            largura_util_cm: 160.0,
            metros_por_rolo: 100.0,
            encolhimento_pct: 0.0,
            velocidade_calandra_m_min: 2.0,
            observacao: String::new(),
        },
        Tecido {
            id: "tec-malha".to_string(),
            nome: "Malha".to_string(),
            largura_util_cm: 160.0,
            metros_por_rolo: 100.0,
            encolhimento_pct: 3.0,
            velocidade_calandra_m_min: 1.8,
            observacao: "Encolhimento padrão 3%".to_string(),
        },
    ]
}

impl Default for PlanejamentoCadastros {
    fn default() -> Self {
        Self {
            impressoras: default_impressoras(),
            tecidos: default_tecidos(),
        }
    }
}

pub fn validar_cadastros(cad: &PlanejamentoCadastros) -> Result<(), String> {
    let mut letras = std::collections::HashSet::new();
    for imp in &cad.impressoras {
        if imp.nome.trim().is_empty() {
            return Err("Todas as impressoras precisam de um nome.".to_string());
        }
        let letra = imp.letra.trim().to_uppercase();
        if letra.chars().count() != 1 || !letra.chars().next().unwrap().is_ascii_alphabetic() {
            return Err(format!(
                "Letra do lote inválida para '{}': informe exatamente 1 letra (A-Z).",
                imp.nome
            ));
        }
        if !letras.insert(letra.clone()) {
            return Err(format!(
                "Letra do lote '{}' está duplicada entre impressoras.",
                letra
            ));
        }
        if !(imp.largura_max_cm > 0.0) {
            return Err(format!(
                "Largura máxima inválida para a impressora '{}'.",
                imp.nome
            ));
        }
        if imp.modos.is_empty() {
            return Err(format!(
                "A impressora '{}' precisa de pelo menos 1 modo de velocidade.",
                imp.nome
            ));
        }
        for m in &imp.modos {
            if m.nome.trim().is_empty() || !(m.metros_hora > 0.0) {
                return Err(format!(
                    "Modo de velocidade inválido na impressora '{}': informe nome e m/h > 0.",
                    imp.nome
                ));
            }
        }
    }

    for tec in &cad.tecidos {
        if tec.nome.trim().is_empty() {
            return Err("Todos os tecidos precisam de um nome.".to_string());
        }
        if !(tec.largura_util_cm > 0.0) {
            return Err(format!("Largura útil inválida para o tecido '{}'.", tec.nome));
        }
        if !(tec.metros_por_rolo > 0.0) {
            return Err(format!(
                "Metros por rolo inválido para o tecido '{}'.",
                tec.nome
            ));
        }
        if tec.encolhimento_pct < 0.0 || tec.encolhimento_pct > 50.0 {
            return Err(format!(
                "Encolhimento fora da faixa (0–50%) para o tecido '{}'.",
                tec.nome
            ));
        }
        if !(tec.velocidade_calandra_m_min > 0.0) {
            return Err(format!(
                "Velocidade na calandra inválida para o tecido '{}'.",
                tec.nome
            ));
        }
    }
    Ok(())
}

// ============================================================================
// Plano de Produção e Itens
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ModoItem {
    Pecas,
    Metros,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ItemPlano {
    pub id: String,
    pub descricao: String,
    pub tecido_id: String,
    pub modo: ModoItem,
    #[serde(default)]
    pub largura_cm: f64,
    #[serde(default)]
    pub altura_cm: f64,
    #[serde(default)]
    pub quantidade: u32,
    #[serde(default)]
    pub metros_corridos: f64,
    #[serde(default)]
    pub nao_girar: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlanoProducao {
    pub id: String,
    pub nome: String,
    #[serde(default)]
    pub criado_em: String,
    #[serde(default)]
    pub atualizado_em: String,
    pub impressora_id: String,
    pub modo_id: String,
    #[serde(default = "default_margem")]
    pub margem_cm: f64,
    #[serde(default = "default_hora_inicio")]
    pub hora_inicio: String,
    #[serde(default)]
    pub itens: Vec<ItemPlano>,
}

// ============================================================================
// Resultado do Cálculo
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ItemCalculado {
    pub id: String,
    pub descricao: String,
    pub tecido_id: String,
    pub tecido_nome: String,
    pub modo: ModoItem,
    pub largura_util_cm: f64,
    pub pecas_por_linha: u32,
    pub linhas: u32,
    pub girado: bool,
    pub lado_transversal_cm: f64,
    pub lado_longitudinal_cm: f64,
    pub sobra_lateral_cm: f64,
    pub aproveitamento_pct: f64,
    pub metros_impressao: f64,
    pub metros_tecido: f64,
    pub encolhimento_pct: f64,
    pub rolos_item: u32,
    pub tempo_impressao_min: f64,
    pub tempo_calandra_min: f64,
    pub erro: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResumoTecido {
    pub tecido_id: String,
    pub tecido_nome: String,
    pub largura_util_cm: f64,
    pub metros_impressao: f64,
    pub metros_tecido: f64,
    pub metros_por_rolo: f64,
    pub rolos_necessarios: u32,
    pub tempo_calandra_min: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResultadoPlano {
    pub impressora_nome: String,
    pub impressora_letra: String,
    pub modo_nome: String,
    pub velocidade_impressao_m_h: f64,
    pub margem_cm: f64,
    pub itens: Vec<ItemCalculado>,
    pub total_pecas: u32,
    pub total_metros_impressao: f64,
    pub total_metros_tecido: f64,
    pub total_rolos: u32,
    pub total_tempo_impressao_min: f64,
    pub total_tempo_calandra_min: f64,
    pub previsao_termino_impressao: String,
    pub previsao_termino_calandra: String,
    pub resumo_por_tecido: Vec<ResumoTecido>,
    pub tem_erros: bool,
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

fn calcular_encaixe_orientacao(
    largura_util_cm: f64,
    margem_cm: f64,
    transversal_cm: f64,
    longitudinal_cm: f64,
    quantidade: u32,
) -> Option<(u32, u32, f64, f64, f64)> {
    if transversal_cm <= 0.0 || longitudinal_cm <= 0.0 || transversal_cm > largura_util_cm + 1e-6 {
        return None;
    }
    let por_linha = ((largura_util_cm + margem_cm) / (transversal_cm + margem_cm)).floor() as u32;
    if por_linha == 0 {
        return None;
    }
    let linhas = if quantidade == 0 {
        0
    } else {
        (quantidade + por_linha - 1) / por_linha
    };
    let metros = (linhas as f64) * (longitudinal_cm + margem_cm) / 100.0;
    let largura_ocupada =
        (por_linha as f64) * transversal_cm + ((por_linha.saturating_sub(1)) as f64) * margem_cm;
    let sobra_lateral = (largura_util_cm - largura_ocupada).max(0.0);
    let aproveitamento = if largura_util_cm > 0.0 {
        ((por_linha as f64) * transversal_cm / largura_util_cm * 100.0).min(100.0)
    } else {
        0.0
    };
    Some((por_linha, linhas, metros, sobra_lateral, aproveitamento))
}

fn somar_minutos_hora(hora_inicio: &str, minutos: f64) -> String {
    let parts: Vec<&str> = hora_inicio.trim().split(':').collect();
    if parts.len() != 2 {
        return "--:--".to_string();
    }
    let h: i64 = match parts[0].parse() {
        Ok(v) if (0..=23).contains(&v) => v,
        _ => return "--:--".to_string(),
    };
    let m: i64 = match parts[1].parse() {
        Ok(v) if (0..=59).contains(&v) => v,
        _ => return "--:--".to_string(),
    };
    let total_min = h * 60 + m + (minutos.round() as i64);
    let dias = total_min.div_euclid(1440);
    let min_dia = total_min.rem_euclid(1440);
    let hf = min_dia / 60;
    let mf = min_dia % 60;
    if dias > 0 {
        format!("{:02}:{:02} (+{}d)", hf, mf, dias)
    } else {
        format!("{:02}:{:02}", hf, mf)
    }
}

pub fn calcular_plano(plano: &PlanoProducao, cad: &PlanejamentoCadastros) -> ResultadoPlano {
    let imp = cad
        .impressoras
        .iter()
        .find(|i| i.id == plano.impressora_id)
        .or_else(|| cad.impressoras.iter().find(|i| i.ativa))
        .or_else(|| cad.impressoras.first());

    let (imp_nome, imp_letra, imp_larg_max, modo_nome, vel_m_h) = match imp {
        Some(i) => {
            let modo = i
                .modos
                .iter()
                .find(|m| m.id == plano.modo_id)
                .or_else(|| i.modos.first());
            let (mn, vh) = match modo {
                Some(m) => (m.nome.clone(), m.metros_hora),
                None => ("Padrão".to_string(), 40.0),
            };
            (
                i.nome.clone(),
                i.letra.trim().to_uppercase(),
                i.largura_max_cm,
                mn,
                vh,
            )
        }
        None => ("Sem impressora".to_string(), "P".to_string(), 180.0, "Padrão".to_string(), 40.0),
    };

    let margem = plano.margem_cm.max(0.0);
    let mut itens_calc = Vec::with_capacity(plano.itens.len());
    let mut total_pecas: u32 = 0;
    let mut total_metros_imp = 0.0;
    let mut total_metros_tec = 0.0;
    let mut total_tempo_imp_min = 0.0;
    let mut total_tempo_cal_min = 0.0;
    let mut tem_erros = false;

    // Agrupamento ordenado por tecido
    let mut mapa_tecidos: BTreeMap<String, (String, f64, f64, f64, f64, f64)> = BTreeMap::new();
    // key: tecido_id -> (nome, largura_util, m_imp, m_tec, metros_por_rolo, tempo_cal)

    for item in &plano.itens {
        let tec = cad
            .tecidos
            .iter()
            .find(|t| t.id == item.tecido_id)
            .or_else(|| cad.tecidos.first());

        let (tec_id, tec_nome, tec_larg, metros_rolo, encolhimento, vel_cal) = match tec {
            Some(t) => (
                t.id.clone(),
                t.nome.clone(),
                t.largura_util_cm,
                t.metros_por_rolo,
                t.encolhimento_pct.max(0.0),
                t.velocidade_calandra_m_min.max(0.1),
            ),
            None => (
                item.tecido_id.clone(),
                "Sem tecido".to_string(),
                160.0,
                100.0,
                0.0,
                2.0,
            ),
        };

        let largura_util = tec_larg.min(imp_larg_max);
        let mut erro: Option<String> = None;
        let mut pecas_por_linha = 0u32;
        let mut linhas = 0u32;
        let mut girado = false;
        let mut lado_t = 0.0;
        let mut lado_l = 0.0;
        let mut sobra_lat = 0.0;
        let mut aprov = 0.0;
        let mut metros_imp = 0.0;

        match item.modo {
            ModoItem::Pecas => {
                total_pecas = total_pecas.saturating_add(item.quantidade);
                let normal = calcular_encaixe_orientacao(
                    largura_util,
                    margem,
                    item.largura_cm,
                    item.altura_cm,
                    item.quantidade,
                );
                let rot = if item.nao_girar {
                    None
                } else {
                    calcular_encaixe_orientacao(
                        largura_util,
                        margem,
                        item.altura_cm,
                        item.largura_cm,
                        item.quantidade,
                    )
                };

                match (normal, rot) {
                    (Some(n), Some(r)) => {
                        // Prefere a orientação que gasta menos metros; em empate, fica normal
                        if r.2 + 1e-6 < n.2 {
                            pecas_por_linha = r.0;
                            linhas = r.1;
                            metros_imp = r.2;
                            sobra_lat = r.3;
                            aprov = r.4;
                            girado = true;
                            lado_t = item.altura_cm;
                            lado_l = item.largura_cm;
                        } else {
                            pecas_por_linha = n.0;
                            linhas = n.1;
                            metros_imp = n.2;
                            sobra_lat = n.3;
                            aprov = n.4;
                            girado = false;
                            lado_t = item.largura_cm;
                            lado_l = item.altura_cm;
                        }
                    }
                    (Some(n), None) => {
                        pecas_por_linha = n.0;
                        linhas = n.1;
                        metros_imp = n.2;
                        sobra_lat = n.3;
                        aprov = n.4;
                        girado = false;
                        lado_t = item.largura_cm;
                        lado_l = item.altura_cm;
                    }
                    (None, Some(r)) => {
                        pecas_por_linha = r.0;
                        linhas = r.1;
                        metros_imp = r.2;
                        sobra_lat = r.3;
                        aprov = r.4;
                        girado = true;
                        lado_t = item.altura_cm;
                        lado_l = item.largura_cm;
                    }
                    (None, None) => {
                        tem_erros = true;
                        erro = Some(format!(
                            "Não cabe na largura útil ({:.0} cm)",
                            largura_util
                        ));
                    }
                }
            }
            ModoItem::Metros => {
                if item.metros_corridos <= 0.0 {
                    tem_erros = true;
                    erro = Some("Informe metros corridos > 0".to_string());
                } else {
                    metros_imp = item.metros_corridos;
                    lado_t = largura_util;
                    lado_l = item.metros_corridos * 100.0;
                    aprov = 100.0;
                }
            }
        }

        let metros_tec = metros_imp * (1.0 + encolhimento / 100.0);
        let rolos_item = if metros_rolo > 0.0 && metros_tec > 0.0 {
            (metros_tec / metros_rolo).ceil() as u32
        } else {
            0
        };
        let tempo_imp_min = if vel_m_h > 0.0 {
            (metros_imp / vel_m_h) * 60.0
        } else {
            0.0
        };
        let tempo_cal_min = if vel_cal > 0.0 {
            metros_tec / vel_cal
        } else {
            0.0
        };

        total_metros_imp += metros_imp;
        total_metros_tec += metros_tec;
        total_tempo_imp_min += tempo_imp_min;
        total_tempo_cal_min += tempo_cal_min;

        if erro.is_none() && metros_imp > 0.0 {
            let entry = mapa_tecidos.entry(tec_id.clone()).or_insert((
                tec_nome.clone(),
                largura_util,
                0.0,
                0.0,
                metros_rolo,
                0.0,
            ));
            entry.2 += metros_imp;
            entry.3 += metros_tec;
            entry.5 += tempo_cal_min;
        }

        itens_calc.push(ItemCalculado {
            id: item.id.clone(),
            descricao: item.descricao.clone(),
            tecido_id: tec_id,
            tecido_nome: tec_nome,
            modo: item.modo.clone(),
            largura_util_cm: round1(largura_util),
            pecas_por_linha,
            linhas,
            girado,
            lado_transversal_cm: round1(lado_t),
            lado_longitudinal_cm: round1(lado_l),
            sobra_lateral_cm: round1(sobra_lat),
            aproveitamento_pct: round1(aprov),
            metros_impressao: round2(metros_imp),
            metros_tecido: round2(metros_tec),
            encolhimento_pct: round1(encolhimento),
            rolos_item,
            tempo_impressao_min: round1(tempo_imp_min),
            tempo_calandra_min: round1(tempo_cal_min),
            erro,
        });
    }

    let mut total_rolos = 0u32;
    let resumo_por_tecido: Vec<ResumoTecido> = mapa_tecidos
        .into_iter()
        .map(|(tid, (tnome, larg, m_imp, m_tec, m_rolo, t_cal))| {
            let rolos = if m_rolo > 0.0 && m_tec > 0.0 {
                (m_tec / m_rolo).ceil() as u32
            } else {
                0
            };
            total_rolos += rolos;
            ResumoTecido {
                tecido_id: tid,
                tecido_nome: tnome,
                largura_util_cm: round1(larg),
                metros_impressao: round2(m_imp),
                metros_tecido: round2(m_tec),
                metros_por_rolo: round1(m_rolo),
                rolos_necessarios: rolos,
                tempo_calandra_min: round1(t_cal),
            }
        })
        .collect();

    let prev_imp = somar_minutos_hora(&plano.hora_inicio, total_tempo_imp_min);
    let prev_cal = somar_minutos_hora(&plano.hora_inicio, total_tempo_cal_min);

    ResultadoPlano {
        impressora_nome: imp_nome,
        impressora_letra: imp_letra,
        modo_nome,
        velocidade_impressao_m_h: round1(vel_m_h),
        margem_cm: round1(margem),
        itens: itens_calc,
        total_pecas,
        total_metros_impressao: round2(total_metros_imp),
        total_metros_tecido: round2(total_metros_tec),
        total_rolos,
        total_tempo_impressao_min: round1(total_tempo_imp_min),
        total_tempo_calandra_min: round1(total_tempo_cal_min),
        previsao_termino_impressao: prev_imp,
        previsao_termino_calandra: prev_cal,
        resumo_por_tecido,
        tem_erros,
    }
}

// ============================================================================
// Formatação e Envio para a Calandragem (via Notepad)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnvioCalandragemResultado {
    pub lote: String,
    pub bloco: String,
    pub enviado_notepad: bool,
    pub aviso: Option<String>,
}

fn re_lotes() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)\b([A-Za-z])(\d{1,3})\b").unwrap())
}

pub fn proximo_lote_livre(texto_notepad: &str, letra: &str) -> String {
    let letra_up = letra
        .trim()
        .chars()
        .next()
        .unwrap_or('T')
        .to_ascii_uppercase();
    let mut maior: u32 = 0;
    for cap in re_lotes().captures_iter(texto_notepad) {
        if let (Some(l), Some(n)) = (cap.get(1), cap.get(2)) {
            if l.as_str().eq_ignore_ascii_case(&letra_up.to_string()) {
                if let Ok(num) = n.as_str().parse::<u32>() {
                    if num > maior {
                        maior = num;
                    }
                }
            }
        }
    }
    let prox = maior + 1;
    format!("{}{:02}", letra_up, prox)
}

fn formatar_metros_br(m: f64) -> String {
    let r = round2(m);
    if (r - r.round()).abs() < 1e-6 {
        format!("{}", r.round() as i64)
    } else {
        format!("{:.2}", r).replace('.', ",")
    }
}

fn limpar_nome_calandragem(s: &str) -> String {
    // O parser da Calandragem usa " - <metros>m" como separador; evita " - " dentro do nome
    s.trim()
        .replace(" - ", " ")
        .replace('–', " ")
        .replace('—', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_uppercase()
}

pub fn montar_bloco_calandragem(
    resultado: &ResultadoPlano,
    texto_notepad_atual: &str,
    lote_manual: Option<&str>,
) -> Result<(String, String), String> {
    let validos: Vec<&ItemCalculado> = resultado
        .itens
        .iter()
        .filter(|i| i.erro.is_none() && i.metros_tecido > 0.0)
        .collect();

    if validos.is_empty() {
        return Err("Não há itens válidos no plano para enviar à Calandragem.".to_string());
    }

    let lote = match lote_manual.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(custom) => custom.to_uppercase(),
        None => proximo_lote_livre(texto_notepad_atual, &resultado.impressora_letra),
    };

    let mut linhas = Vec::with_capacity(validos.len() + 1);
    linhas.push(lote.clone());
    for item in validos {
        let nome = if item.descricao.trim().is_empty() {
            limpar_nome_calandragem(&item.tecido_nome)
        } else {
            let desc = limpar_nome_calandragem(&item.descricao);
            let tec = limpar_nome_calandragem(&item.tecido_nome);
            if desc.contains(&tec) {
                desc
            } else {
                format!("{desc} ({tec})")
            }
        };
        linhas.push(format!("{} - {}m", nome, formatar_metros_br(item.metros_tecido)));
    }

    Ok((lote, linhas.join("\n")))
}

// ============================================================================
// Persistência Atômica de Planos (planejamento.json)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PlanosArquivo {
    #[serde(default)]
    planos: Vec<PlanoProducao>,
}

pub struct PlanejamentoStore {
    arquivo: PathBuf,
    cache: Mutex<Vec<PlanoProducao>>,
}

impl PlanejamentoStore {
    pub fn new(dados_dir: PathBuf) -> Self {
        let arquivo = dados_dir.join("planejamento.json");
        let planos = Self::carregar_do_disco(&arquivo);
        Self {
            arquivo,
            cache: Mutex::new(planos),
        }
    }

    fn carregar_do_disco(arquivo: &Path) -> Vec<PlanoProducao> {
        if let Ok(texto) = fs::read_to_string(arquivo) {
            if let Ok(dados) = serde_json::from_str::<PlanosArquivo>(&texto) {
                return dados.planos;
            }
        }
        Vec::new()
    }

    fn salvar_atomico(&self, planos: &[PlanoProducao]) -> Result<(), String> {
        if let Some(parent) = self.arquivo.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Erro ao criar pasta de planejamento: {e}"))?;
        }
        let payload = PlanosArquivo {
            planos: planos.to_vec(),
        };
        let json = serde_json::to_string_pretty(&payload)
            .map_err(|e| format!("Erro ao serializar planos: {e}"))?;
        let tmp = self.arquivo.with_extension("json.tmp");
        fs::write(&tmp, json).map_err(|e| format!("Erro ao gravar planejamento temporário: {e}"))?;
        fs::rename(&tmp, &self.arquivo)
            .map_err(|e| format!("Erro ao salvar planejamento.json: {e}"))?;
        Ok(())
    }

    pub fn listar(&self) -> Vec<PlanoProducao> {
        self.cache.lock().unwrap().clone()
    }

    pub fn salvar(&self, mut plano: PlanoProducao) -> Result<PlanoProducao, String> {
        let agora = Local::now().format("%d/%m/%Y %H:%M").to_string();
        if plano.id.trim().is_empty() {
            plano.id = format!("pln-{}", Local::now().timestamp_millis());
        }
        if plano.criado_em.trim().is_empty() {
            plano.criado_em = agora.clone();
        }
        plano.atualizado_em = agora;

        let mut guard = self.cache.lock().map_err(|e| e.to_string())?;
        if let Some(pos) = guard.iter().position(|p| p.id == plano.id) {
            guard[pos] = plano.clone();
        } else {
            guard.insert(0, plano.clone());
        }
        self.salvar_atomico(&guard)?;
        Ok(plano)
    }

    pub fn excluir(&self, id: &str) -> Result<(), String> {
        let mut guard = self.cache.lock().map_err(|e| e.to_string())?;
        guard.retain(|p| p.id != id);
        self.salvar_atomico(&guard)?;
        Ok(())
    }
}

// ============================================================================
// Testes Unitários
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    fn cadastros_teste() -> PlanejamentoCadastros {
        let mut cad = PlanejamentoCadastros::default();
        cad.impressoras.push(Impressora {
            id: "imp-320".to_string(),
            nome: "Larga 320".to_string(),
            letra: "L".to_string(),
            largura_max_cm: 320.0,
            modos: vec![ModoVelocidade {
                id: "l-prod".to_string(),
                nome: "Produção".to_string(),
                metros_hora: 60.0,
            }],
            ativa: true,
        });
        cad.tecidos.push(Tecido {
            id: "tec-320".to_string(),
            nome: "Largo 320".to_string(),
            largura_util_cm: 320.0,
            metros_por_rolo: 100.0,
            encolhimento_pct: 0.0,
            velocidade_calandra_m_min: 2.0,
            observacao: String::new(),
        });
        cad
    }

    #[test]
    fn test_exemplo_usuario_cangas_e_cordoba() {
        let cad = cadastros_teste();
        let plano = PlanoProducao {
            id: "p1".into(),
            nome: "Teste".into(),
            criado_em: "".into(),
            atualizado_em: "".into(),
            impressora_id: "imp-tex".into(),
            modo_id: "tex-prod".into(),
            margem_cm: 2.0,
            hora_inicio: "08:00".into(),
            itens: vec![
                ItemPlano {
                    id: "i1".into(),
                    descricao: "Canga 140x120".into(),
                    tecido_id: "tec-cordoba".into(),
                    modo: ModoItem::Pecas,
                    largura_cm: 140.0,
                    altura_cm: 120.0,
                    quantidade: 44,
                    metros_corridos: 0.0,
                    nao_girar: false,
                },
                ItemPlano {
                    id: "i2".into(),
                    descricao: "Canga 140x100".into(),
                    tecido_id: "tec-cordoba".into(),
                    modo: ModoItem::Pecas,
                    largura_cm: 140.0,
                    altura_cm: 100.0,
                    quantidade: 100,
                    metros_corridos: 0.0,
                    nao_girar: false,
                },
                ItemPlano {
                    id: "i3".into(),
                    descricao: "Tecido Córdoba".into(),
                    tecido_id: "tec-cordoba".into(),
                    modo: ModoItem::Metros,
                    largura_cm: 0.0,
                    altura_cm: 0.0,
                    quantidade: 0,
                    metros_corridos: 90.0,
                    nao_girar: false,
                },
            ],
        };

        let res = calcular_plano(&plano, &cad);
        assert!(!res.tem_erros);
        assert_eq!(res.itens[0].metros_impressao, 53.68);
        assert!(!res.itens[0].girado);
        assert_eq!(res.itens[1].metros_impressao, 102.0);
        assert_eq!(res.itens[2].metros_impressao, 90.0);
        assert_eq!(res.total_metros_impressao, 245.68);
        assert_eq!(res.total_pecas, 144);
        assert_eq!(res.total_rolos, 3);
        // 245.68m / 50m/h = 4.9136h = 294.8 min -> 08:00 + 295min = 12:55
        assert_eq!(res.previsao_termino_impressao, "12:55");
    }

    #[test]
    fn test_peca_girada_mais_economica_e_trava_nao_girar() {
        let cad = cadastros_teste();
        // Peça 70x150 em rolo 160cm com margem 2cm:
        // Normal (70 na largura): cabem 2 por linha (70+2+70=142 <= 160) -> 10 peças = 5 linhas * 1.52 = 7.60m
        // Girada (150 na largura): cabe 1 por linha -> 10 linhas * 0.72 = 7.20m (mais econômica!)
        let plano = PlanoProducao {
            id: "p2".into(),
            nome: "Giro".into(),
            criado_em: "".into(),
            atualizado_em: "".into(),
            impressora_id: "imp-tex".into(),
            modo_id: "tex-prod".into(),
            margem_cm: 2.0,
            hora_inicio: "08:00".into(),
            itens: vec![
                ItemPlano {
                    id: "g1".into(),
                    descricao: "Livre".into(),
                    tecido_id: "tec-cordoba".into(),
                    modo: ModoItem::Pecas,
                    largura_cm: 70.0,
                    altura_cm: 150.0,
                    quantidade: 10,
                    metros_corridos: 0.0,
                    nao_girar: false,
                },
                ItemPlano {
                    id: "g2".into(),
                    descricao: "Travado".into(),
                    tecido_id: "tec-cordoba".into(),
                    modo: ModoItem::Pecas,
                    largura_cm: 70.0,
                    altura_cm: 150.0,
                    quantidade: 10,
                    metros_corridos: 0.0,
                    nao_girar: true,
                },
            ],
        };

        let res = calcular_plano(&plano, &cad);
        assert!(res.itens[0].girado);
        assert_eq!(res.itens[0].metros_impressao, 7.2);
        assert!(!res.itens[1].girado);
        assert_eq!(res.itens[1].pecas_por_linha, 2);
        assert_eq!(res.itens[1].metros_impressao, 7.6);
    }

    #[test]
    fn test_duas_pecas_lado_a_lado_rolo_320_e_peca_nao_cabe() {
        let cad = cadastros_teste();
        let plano = PlanoProducao {
            id: "p3".into(),
            nome: "320".into(),
            criado_em: "".into(),
            atualizado_em: "".into(),
            impressora_id: "imp-320".into(),
            modo_id: "l-prod".into(),
            margem_cm: 2.0,
            hora_inicio: "08:00".into(),
            itens: vec![
                ItemPlano {
                    id: "a".into(),
                    descricao: "Canga 140x120".into(),
                    tecido_id: "tec-320".into(),
                    modo: ModoItem::Pecas,
                    largura_cm: 140.0,
                    altura_cm: 120.0,
                    quantidade: 44,
                    metros_corridos: 0.0,
                    nao_girar: false,
                },
                ItemPlano {
                    id: "b".into(),
                    descricao: "Gigante".into(),
                    tecido_id: "tec-320".into(),
                    modo: ModoItem::Pecas,
                    largura_cm: 350.0,
                    altura_cm: 350.0,
                    quantidade: 1,
                    metros_corridos: 0.0,
                    nao_girar: false,
                },
            ],
        };

        let res = calcular_plano(&plano, &cad);
        // 2 por linha -> 22 linhas * 1.22m = 26.84m
        assert_eq!(res.itens[0].pecas_por_linha, 2);
        assert_eq!(res.itens[0].linhas, 22);
        assert_eq!(res.itens[0].metros_impressao, 26.84);
        assert!(res.itens[1].erro.is_some());
        assert!(res.tem_erros);
    }

    #[test]
    fn test_encolhimento_e_bloco_calandragem() {
        let cad = cadastros_teste();
        let plano = PlanoProducao {
            id: "p4".into(),
            nome: "Malha".into(),
            criado_em: "".into(),
            atualizado_em: "".into(),
            impressora_id: "imp-tex".into(),
            modo_id: "tex-prod".into(),
            margem_cm: 2.0,
            hora_inicio: "08:00".into(),
            itens: vec![ItemPlano {
                id: "m1".into(),
                descricao: "Camisas".into(),
                tecido_id: "tec-malha".into(), // 3% encolhimento
                modo: ModoItem::Metros,
                largura_cm: 0.0,
                altura_cm: 0.0,
                quantidade: 0,
                metros_corridos: 100.0,
                nao_girar: false,
            }],
        };
        let res = calcular_plano(&plano, &cad);
        assert_eq!(res.itens[0].metros_impressao, 100.0);
        assert_eq!(res.itens[0].metros_tecido, 103.0);
        assert_eq!(res.total_rolos, 2); // 103m / 100m = 2 rolos

        let (lote, bloco) = montar_bloco_calandragem(&res, "T01\nX - 10m\nT06\nY - 20m", None).unwrap();
        assert_eq!(lote, "T07");
        assert!(bloco.starts_with("T07\nCAMISAS (MALHA) - 103m"));
    }
}
