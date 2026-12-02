use crate::core::config::ConfigManager;
use crate::core::zap_client::{self, ConexaoInfo, ZapApiConfig};
use crate::core::zap_srv::{formatar_jid_legivel, ZapChat, ZapMensagem, ZapService, ZapStatus};
use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WhatsappConfigPayload {
    pub porta: u16,
    pub token: String,
    pub auto_iniciar: bool,
    #[serde(default)]
    pub api_url: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub instancia: String,
}

fn ler_config(cfg: &ConfigManager) -> WhatsappConfigPayload {
    let c = cfg.get();
    let sec = c.secoes.get("whatsapp");

    let porta = sec
        .and_then(|s| s.get("porta"))
        .and_then(|v| {
            v.as_u64()
                .or_else(|| v.as_str().and_then(|s| s.parse().ok()))
        })
        .unwrap_or(5050) as u16;

    let token = sec
        .and_then(|s| s.get("token"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("EVO_TOKEN").ok())
        .unwrap_or_default();

    let auto_iniciar = sec
        .and_then(|s| s.get("auto_iniciar"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let api_url = sec
        .and_then(|s| s.get("api_url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| std::env::var("EVO_API_URL").ok())
        .unwrap_or_default();

    let api_key = sec
        .and_then(|s| s.get("api_key"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| token.clone());

    let instancia = sec
        .and_then(|s| s.get("instancia"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_default();

    WhatsappConfigPayload {
        porta,
        token,
        auto_iniciar,
        api_url,
        api_key,
        instancia,
    }
}

fn api_cfg_from(cfg: &ConfigManager) -> ZapApiConfig {
    let p = ler_config(cfg);
    ZapApiConfig {
        api_url: p.api_url,
        api_key: if p.api_key.trim().is_empty() {
            p.token
        } else {
            p.api_key
        },
        instancia: p.instancia,
    }
}

#[tauri::command]
pub fn whatsapp_get_config(cfg: State<'_, ConfigManager>) -> WhatsappConfigPayload {
    ler_config(&cfg)
}

#[tauri::command]
pub fn whatsapp_save_config(
    cfg: State<'_, ConfigManager>,
    payload: WhatsappConfigPayload,
) -> Result<(), String> {
    cfg.update(|c| {
        c.secoes.insert(
            "whatsapp".to_string(),
            json!({
                "porta": payload.porta,
                "token": payload.token.trim(),
                "auto_iniciar": payload.auto_iniciar,
                "api_url": payload.api_url.trim(),
                "api_key": payload.api_key.trim(),
                "instancia": payload.instancia.trim(),
            }),
        );
    })?;
    Ok(())
}

#[tauri::command]
pub fn whatsapp_status(srv: State<'_, ZapService>) -> ZapStatus {
    srv.status()
}

#[tauri::command]
pub fn whatsapp_historico(srv: State<'_, ZapService>) -> Vec<ZapMensagem> {
    srv.historico()
}

#[tauri::command]
pub fn whatsapp_listar_chats(srv: State<'_, ZapService>) -> Vec<ZapChat> {
    srv.listar_chats()
}

#[tauri::command]
pub fn whatsapp_marcar_lido(
    app: AppHandle,
    srv: State<'_, ZapService>,
    chat_jid: String,
) -> Vec<ZapChat> {
    srv.marcar_lido(&app, &chat_jid)
}

#[tauri::command]
pub fn whatsapp_alternar_fixado(
    app: AppHandle,
    srv: State<'_, ZapService>,
    chat_jid: String,
) -> Vec<ZapChat> {
    srv.alternar_fixado(&app, &chat_jid)
}

#[tauri::command]
pub fn whatsapp_iniciar_conversa(
    app: AppHandle,
    srv: State<'_, ZapService>,
    telefone_ou_jid: String,
    nome: Option<String>,
) -> Result<ZapChat, String> {
    srv.iniciar_conversa(&app, &telefone_ou_jid, nome)
}

#[tauri::command]
pub fn whatsapp_limpar(app: AppHandle, srv: State<'_, ZapService>) {
    srv.limpar_historico(&app);
}

#[tauri::command]
pub async fn whatsapp_iniciar(
    app: AppHandle,
    cfg: State<'_, ConfigManager>,
    srv: State<'_, ZapService>,
    porta: u16,
    token: String,
    auto_iniciar: bool,
) -> Result<ZapStatus, String> {
    let atual = ler_config(&cfg);
    let _ = whatsapp_save_config(
        cfg,
        WhatsappConfigPayload {
            porta,
            token: token.clone(),
            auto_iniciar,
            api_url: atual.api_url,
            api_key: atual.api_key,
            instancia: atual.instancia,
        },
    );
    srv.start(app, porta, Some(token)).await
}

#[tauri::command]
pub fn whatsapp_parar(app: AppHandle, srv: State<'_, ZapService>) -> ZapStatus {
    srv.stop(&app)
}

#[tauri::command]
pub fn whatsapp_injetar_teste(app: AppHandle, srv: State<'_, ZapService>) -> ZapMensagem {
    srv.injetar_teste(&app)
}

#[tauri::command]
pub async fn whatsapp_testar_api(
    cfg: State<'_, ConfigManager>,
    api_url: Option<String>,
    api_key: Option<String>,
    instancia: Option<String>,
) -> Result<ConexaoInfo, String> {
    let mut api_cfg = api_cfg_from(&cfg);
    if let Some(u) = api_url {
        api_cfg.api_url = u;
    }
    if let Some(k) = api_key {
        api_cfg.api_key = k;
    }
    if let Some(i) = instancia {
        api_cfg.instancia = i;
    }
    zap_client::testar_conexao(&api_cfg).await
}

#[tauri::command]
pub async fn whatsapp_sincronizar_grupos(
    app: AppHandle,
    cfg: State<'_, ConfigManager>,
    srv: State<'_, ZapService>,
) -> Result<Vec<ZapChat>, String> {
    let api_cfg = api_cfg_from(&cfg);
    let grupos = zap_client::sincronizar_grupos(&api_cfg).await?;
    Ok(srv.mesclar_chats_sincronizados(&app, grupos))
}

#[tauri::command]
pub async fn whatsapp_enviar_texto(
    app: AppHandle,
    cfg: State<'_, ConfigManager>,
    srv: State<'_, ZapService>,
    chat_jid: String,
    nome_chat: Option<String>,
    texto: String,
    reply_to_id: Option<String>,
    reply_preview: Option<String>,
) -> Result<ZapMensagem, String> {
    let limpo = texto.trim();
    if limpo.is_empty() {
        return Err("Digite uma mensagem para enviar.".to_string());
    }
    let api_cfg = api_cfg_from(&cfg);
    let id_ret = zap_client::enviar_texto(&api_cfg, &chat_jid, limpo, reply_to_id.as_deref()).await?;

    let now_ms = Local::now().timestamp_millis();
    let hora = Local::now().format("%H:%M:%S").to_string();
    let eh_grupo = chat_jid.ends_with("@g.us");
    let nome = nome_chat
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| formatar_jid_legivel(&chat_jid));

    let msg = ZapMensagem {
        id: if id_ret.is_empty() {
            format!("out_{now_ms}")
        } else {
            id_ret
        },
        chat_jid,
        hora,
        timestamp_ms: now_ms,
        grupo: nome,
        autor: "Você".to_string(),
        texto: limpo.to_string(),
        tipo_midia: "texto".to_string(),
        from_me: true,
        eh_grupo,
        status: "ok".to_string(),
        reply_to_id,
        reply_preview,
    };

    Ok(srv.registrar_enviada(&app, msg))
}

#[tauri::command]
pub async fn whatsapp_enviar_midia(
    app: AppHandle,
    cfg: State<'_, ConfigManager>,
    srv: State<'_, ZapService>,
    chat_jid: String,
    nome_chat: Option<String>,
    fonte: String,
    nome_arquivo: Option<String>,
    legenda: Option<String>,
) -> Result<ZapMensagem, String> {
    let api_cfg = api_cfg_from(&cfg);
    let (id_ret, tipo_midia, resumo) = zap_client::enviar_midia(
        &api_cfg,
        &chat_jid,
        &fonte,
        nome_arquivo.as_deref(),
        legenda.as_deref(),
    )
    .await?;

    let now_ms = Local::now().timestamp_millis();
    let hora = Local::now().format("%H:%M:%S").to_string();
    let eh_grupo = chat_jid.ends_with("@g.us");
    let nome = nome_chat
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| formatar_jid_legivel(&chat_jid));

    let msg = ZapMensagem {
        id: if id_ret.is_empty() {
            format!("out_media_{now_ms}")
        } else {
            id_ret
        },
        chat_jid,
        hora,
        timestamp_ms: now_ms,
        grupo: nome,
        autor: "Você".to_string(),
        texto: resumo,
        tipo_midia,
        from_me: true,
        eh_grupo,
        status: "ok".to_string(),
        reply_to_id: None,
        reply_preview: None,
    };

    Ok(srv.registrar_enviada(&app, msg))
}
