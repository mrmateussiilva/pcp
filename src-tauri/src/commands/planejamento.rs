use crate::core::config::ConfigManager;
use crate::core::notepad_srv::NotepadService;
use crate::core::planejamento::{
    self, EnvioCalandragemResultado, PlanejamentoCadastros, PlanejamentoStore, PlanoProducao,
    ResultadoPlano,
};
use tauri::State;

fn carregar_cadastros(cfg_mgr: &ConfigManager) -> PlanejamentoCadastros {
    let cfg = cfg_mgr.get();
    cfg.secoes
        .get("planejamento")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub fn planejamento_get_cadastros(cfg_mgr: State<ConfigManager>) -> PlanejamentoCadastros {
    carregar_cadastros(&cfg_mgr)
}

#[tauri::command]
pub fn planejamento_salvar_cadastros(
    cfg_mgr: State<ConfigManager>,
    cadastros: PlanejamentoCadastros,
) -> Result<PlanejamentoCadastros, String> {
    planejamento::validar_cadastros(&cadastros)?;
    let val = serde_json::to_value(&cadastros).map_err(|e| e.to_string())?;
    cfg_mgr.update(|c| {
        c.secoes.insert("planejamento".to_string(), val);
    })?;
    Ok(cadastros)
}

#[tauri::command]
pub fn planejamento_calcular(
    cfg_mgr: State<ConfigManager>,
    plano: PlanoProducao,
) -> ResultadoPlano {
    let cad = carregar_cadastros(&cfg_mgr);
    planejamento::calcular_plano(&plano, &cad)
}

#[tauri::command]
pub fn planejamento_listar_planos(store: State<PlanejamentoStore>) -> Vec<PlanoProducao> {
    store.listar()
}

#[tauri::command]
pub fn planejamento_salvar_plano(
    store: State<PlanejamentoStore>,
    plano: PlanoProducao,
) -> Result<PlanoProducao, String> {
    store.salvar(plano)
}

#[tauri::command]
pub fn planejamento_excluir_plano(
    store: State<PlanejamentoStore>,
    id: String,
) -> Result<(), String> {
    store.excluir(&id)
}

#[tauri::command]
pub fn planejamento_enviar_calandragem(
    cfg_mgr: State<ConfigManager>,
    notepad: State<NotepadService>,
    plano: PlanoProducao,
    lote_manual: Option<String>,
) -> Result<EnvioCalandragemResultado, String> {
    let cad = carregar_cadastros(&cfg_mgr);
    let res = planejamento::calcular_plano(&plano, &cad);
    let st = notepad.status();
    let (lote, bloco) =
        planejamento::montar_bloco_calandragem(&res, &st.text, lote_manual.as_deref())?;

    if st.rodando {
        let novo_texto = if st.text.trim().is_empty() {
            bloco.clone()
        } else {
            format!("{}\n\n{}", st.text.trim_end(), bloco)
        };
        notepad.set_texto(novo_texto, "Planejamento".to_string());
        Ok(EnvioCalandragemResultado {
            lote,
            bloco,
            enviado_notepad: true,
            aviso: None,
        })
    } else {
        Ok(EnvioCalandragemResultado {
            lote,
            bloco,
            enviado_notepad: false,
            aviso: Some(
                "Notepad está desligado. O bloco foi copiado para a área de transferência."
                    .to_string(),
            ),
        })
    }
}
