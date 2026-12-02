use crate::core::zap_srv::ZapChat;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZapApiConfig {
    pub api_url: String,
    pub api_key: String,
    pub instancia: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConexaoInfo {
    pub conectado: bool,
    pub estado: String,
    pub detalhe: String,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| format!("Erro ao inicializar cliente HTTP: {e}"))
}

fn base_url(cfg: &ZapApiConfig) -> Result<String, String> {
    let u = cfg.api_url.trim().trim_end_matches('/');
    if u.is_empty() {
        return Err("Configure a URL da API do Evolution Go nas configurações do WhatsApp.".to_string());
    }
    if !u.starts_with("http://") && !u.starts_with("https://") {
        return Ok(format!("http://{u}"));
    }
    Ok(u.to_string())
}

fn destino_para_evolution(chat_jid: &str) -> String {
    let j = chat_jid.trim();
    if j.ends_with("@g.us") {
        j.to_string()
    } else {
        j.split('@').next().unwrap_or(j).to_string()
    }
}

fn extrair_id_resposta(body: &Value) -> String {
    body.get("data")
        .and_then(|d| {
            d.get("Info")
                .and_then(|i| i.get("ID").or_else(|| i.get("Id")))
                .or_else(|| d.get("key").and_then(|k| k.get("id")))
                .or_else(|| d.get("id"))
        })
        .or_else(|| body.get("key").and_then(|k| k.get("id")))
        .or_else(|| body.get("id"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

pub async fn testar_conexao(cfg: &ZapApiConfig) -> Result<ConexaoInfo, String> {
    let base = base_url(cfg)?;
    let client = build_client()?;

    // 1. Evolution Go: GET /instance/status
    let url_go = format!("{base}/instance/status");
    let mut resp = client
        .get(&url_go)
        .header("apikey", cfg.api_key.trim())
        .send()
        .await
        .map_err(|e| format!("Falha ao conectar em {base}: {e}"))?;

    // Fallback Evolution API v2: GET /instance/connectionState/{instancia}
    if resp.status().as_u16() == 404 && !cfg.instancia.trim().is_empty() {
        let url_v2 = format!("{base}/instance/connectionState/{}", cfg.instancia.trim());
        resp = client
            .get(&url_v2)
            .header("apikey", cfg.api_key.trim())
            .send()
            .await
            .map_err(|e| format!("Falha ao conectar em {url_v2}: {e}"))?;
    }

    let status_code = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    if !status_code.is_success() {
        return Err(format!("HTTP {} — {}", status_code.as_u16(), txt));
    }

    let v: Value = serde_json::from_str(&txt).unwrap_or(Value::Null);
    let connected_bool = v
        .get("data")
        .and_then(|d| d.get("Connected").or_else(|| d.get("connected")))
        .and_then(|b| b.as_bool())
        .or_else(|| v.get("connected").and_then(|b| b.as_bool()));

    let state_str = v
        .get("instance")
        .and_then(|i| i.get("state"))
        .or_else(|| v.get("data").and_then(|d| d.get("state").or_else(|| d.get("status"))))
        .or_else(|| v.get("state"))
        .and_then(|s| s.as_str())
        .unwrap_or(if connected_bool == Some(true) { "connected" } else { "ok" })
        .to_string();

    let conectado = connected_bool.unwrap_or_else(|| {
        let low = state_str.to_lowercase();
        low == "open" || low == "connected" || low == "online" || low == "ok"
    });

    Ok(ConexaoInfo {
        conectado,
        estado: state_str,
        detalhe: if conectado {
            "Instância Evolution conectada e pronta para envio.".to_string()
        } else {
            format!("Instância respondeu, mas ainda não está aberta ({txt}).")
        },
    })
}

pub async fn sincronizar_grupos(cfg: &ZapApiConfig) -> Result<Vec<ZapChat>, String> {
    let base = base_url(cfg)?;
    let client = build_client()?;

    // 1. Evolution Go: GET /group/list
    let url_go = format!("{base}/group/list");
    let mut resp = client
        .get(&url_go)
        .header("apikey", cfg.api_key.trim())
        .send()
        .await
        .map_err(|e| format!("Erro ao consultar grupos em {url_go}: {e}"))?;

    // Fallback Evolution v2: GET /group/fetchAllGroups/{instancia}?getParticipants=false
    if resp.status().as_u16() == 404 && !cfg.instancia.trim().is_empty() {
        let url_v2 = format!(
            "{base}/group/fetchAllGroups/{}?getParticipants=false",
            cfg.instancia.trim()
        );
        resp = client
            .get(&url_v2)
            .header("apikey", cfg.api_key.trim())
            .send()
            .await
            .map_err(|e| format!("Erro ao consultar grupos em {url_v2}: {e}"))?;
    }

    let status_code = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    if !status_code.is_success() {
        return Err(format!("Falha ao listar grupos (HTTP {}): {}", status_code.as_u16(), txt));
    }

    let v: Value = serde_json::from_str(&txt)
        .map_err(|e| format!("Resposta inválida ao listar grupos: {e}"))?;

    let arr = v
        .as_array()
        .or_else(|| v.get("data").and_then(|d| d.as_array()))
        .or_else(|| v.get("groups").and_then(|d| d.as_array()))
        .cloned()
        .unwrap_or_default();

    let mut chats = Vec::new();
    for item in arr {
        let jid = item
            .get("JID")
            .or_else(|| item.get("jid"))
            .or_else(|| item.get("id"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        if jid.is_empty() {
            continue;
        }

        let nome = item
            .get("Name")
            .or_else(|| item.get("name"))
            .or_else(|| item.get("subject"))
            .and_then(|x| x.as_str())
            .unwrap_or(&jid)
            .trim()
            .to_string();

        chats.push(ZapChat {
            jid: jid.clone(),
            nome,
            eh_grupo: jid.ends_with("@g.us"),
            ultima_msg: String::new(),
            ultima_hora: String::new(),
            ultima_ts: 0,
            nao_lidas: 0,
            fixado: false,
        });
    }

    Ok(chats)
}

pub async fn enviar_texto(
    cfg: &ZapApiConfig,
    chat_jid: &str,
    texto: &str,
    reply_to_id: Option<&str>,
) -> Result<String, String> {
    let base = base_url(cfg)?;
    let client = build_client()?;
    let number = destino_para_evolution(chat_jid);

    let mut payload = json!({
        "number": number,
        "text": texto,
    });

    if let Some(rid) = reply_to_id.filter(|s| !s.trim().is_empty()) {
        payload["quoted"] = json!({
            "key": { "id": rid }
        });
    }

    // 1. Evolution Go: POST /send/text
    let url_go = format!("{base}/send/text");
    let mut resp = client
        .post(&url_go)
        .header("apikey", cfg.api_key.trim())
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Erro de rede ao enviar texto: {e}"))?;

    // Fallback Evolution API v2: POST /message/sendText/{instancia}
    if resp.status().as_u16() == 404 && !cfg.instancia.trim().is_empty() {
        let url_v2 = format!("{base}/message/sendText/{}", cfg.instancia.trim());
        resp = client
            .post(&url_v2)
            .header("apikey", cfg.api_key.trim())
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Erro de rede ao enviar texto (v2): {e}"))?;
    }

    let status = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("Evolution recusou o envio (HTTP {}): {}", status.as_u16(), txt));
    }

    let v: Value = serde_json::from_str(&txt).unwrap_or(Value::Null);
    Ok(extrair_id_resposta(&v))
}

fn detectar_mime_e_tipo(nome: &str) -> (&'static str, &'static str) {
    let ext = Path::new(nome)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "jpg" | "jpeg" => ("image/jpeg", "image"),
        "png" => ("image/png", "image"),
        "webp" => ("image/webp", "image"),
        "gif" => ("image/gif", "image"),
        "mp4" => ("video/mp4", "video"),
        "mp3" => ("audio/mpeg", "audio"),
        "ogg" | "opus" => ("audio/ogg", "audio"),
        "pdf" => ("application/pdf", "document"),
        "tif" | "tiff" => ("image/tiff", "document"),
        _ => ("application/octet-stream", "document"),
    }
}

/// Envia imagem ou documento a partir de um caminho em disco OU de uma data-URL base64 (print colado com Ctrl+V).
/// Retorna `(id_msg, tipo_midia, resumo_texto)`.
pub async fn enviar_midia(
    cfg: &ZapApiConfig,
    chat_jid: &str,
    fonte: &str,
    nome_opt: Option<&str>,
    legenda_opt: Option<&str>,
) -> Result<(String, String, String), String> {
    let base = base_url(cfg)?;
    let client = build_client()?;
    let number = destino_para_evolution(chat_jid);
    let legenda = legenda_opt.unwrap_or("").trim();

    let (data_url, raw_b64, mime, media_type, filename) = if fonte.starts_with("data:") {
        let comma = fonte.find(',').ok_or("Data URL inválida.")?;
        let header = &fonte[5..comma];
        let mime_str = header.split(';').next().unwrap_or("image/png");
        let raw = fonte[comma + 1..].trim().to_string();
        let ext = match mime_str {
            "image/jpeg" => "jpg",
            "image/webp" => "webp",
            "application/pdf" => "pdf",
            _ => "png",
        };
        let fname = nome_opt
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("anexo.{ext}"));
        let mtype = if mime_str.starts_with("image/") {
            "image"
        } else {
            "document"
        };
        (
            fonte.to_string(),
            raw,
            mime_str.to_string(),
            mtype.to_string(),
            fname,
        )
    } else {
        let p = Path::new(fonte);
        if !p.is_file() {
            return Err("Arquivo selecionado não existe.".to_string());
        }
        let bytes = fs::read(p).map_err(|e| format!("Erro ao ler arquivo: {e}"))?;
        let fname = nome_opt
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string())
            .or_else(|| p.file_name().map(|n| n.to_string_lossy().to_string()))
            .unwrap_or_else(|| "arquivo.bin".to_string());
        let (mime_s, mtype_s) = detectar_mime_e_tipo(&fname);
        let raw = BASE64.encode(&bytes);
        let durl = format!("data:{mime_s};base64,{raw}");
        (
            durl,
            raw,
            mime_s.to_string(),
            mtype_s.to_string(),
            fname,
        )
    };

    // 1. Evolution Go: POST /send/media
    let payload_go = json!({
        "number": number,
        "type": media_type,
        "media": data_url,
        "caption": legenda,
        "filename": filename,
    });

    let url_go = format!("{base}/send/media");
    let mut resp = client
        .post(&url_go)
        .header("apikey", cfg.api_key.trim())
        .json(&payload_go)
        .send()
        .await
        .map_err(|e| format!("Erro de rede ao enviar mídia: {e}"))?;

    // Fallback Evolution API v2: POST /message/sendMedia/{instancia}
    if resp.status().as_u16() == 404 && !cfg.instancia.trim().is_empty() {
        let payload_v2 = json!({
            "number": number,
            "mediatype": media_type,
            "mimetype": mime,
            "caption": legenda,
            "media": raw_b64,
            "fileName": filename,
        });
        let url_v2 = format!("{base}/message/sendMedia/{}", cfg.instancia.trim());
        resp = client
            .post(&url_v2)
            .header("apikey", cfg.api_key.trim())
            .json(&payload_v2)
            .send()
            .await
            .map_err(|e| format!("Erro de rede ao enviar mídia (v2): {e}"))?;
    }

    let status = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("Evolution recusou a mídia (HTTP {}): {}", status.as_u16(), txt));
    }

    let v: Value = serde_json::from_str(&txt).unwrap_or(Value::Null);
    let id = extrair_id_resposta(&v);
    let tipo_pt = if media_type == "image" {
        "imagem".to_string()
    } else {
        "documento".to_string()
    };
    let resumo = if media_type == "image" {
        if legenda.is_empty() {
            format!("[FOTO: {filename}]")
        } else {
            format!("[FOTO] {legenda}")
        }
    } else if legenda.is_empty() {
        format!("[DOC: {filename}]")
    } else {
        format!("[DOC: {filename}] {legenda}")
    };

    Ok((id, tipo_pt, resumo))
}

