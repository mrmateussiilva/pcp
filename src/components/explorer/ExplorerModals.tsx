import { invoke } from "@tauri-apps/api/core";
import { Camera, Loader2, Scissors, Square, Upload, X } from "lucide-react";
import { CortadorSimulacao, ExplorerItem } from "./types";

export interface ExplorerModalsProps {
  operando: boolean;

  // Nova pasta
  modalNovaPasta: boolean;
  setModalNovaPasta: (v: boolean) => void;
  novaPastaNome: string;
  setNovaPastaNome: (v: string) => void;
  confirmarNovaPasta: () => void;

  // Renomear
  modalRenomear: ExplorerItem | null;
  setModalRenomear: (v: ExplorerItem | null) => void;
  renomearNome: string;
  setRenomearNome: (v: string) => void;
  confirmarRenomear: () => void;

  // Excluir
  modalExcluir: ExplorerItem[] | null;
  setModalExcluir: (v: ExplorerItem[] | null) => void;
  confirmarExcluir: () => void;

  // Cortar Painéis
  modalCortar: ExplorerItem[] | null;
  setModalCortar: (v: ExplorerItem[] | null) => void;
  cutModo: "Automático" | "Medidas personalizadas";
  setCutModo: (v: "Automático" | "Medidas personalizadas") => void;
  cutGabarito: string;
  setCutGabarito: (v: string) => void;
  cutMedida: string;
  setCutMedida: (v: string) => void;
  cutMedidasLista: string;
  setCutMedidasLista: (v: string) => void;
  cutTipo: "horizontal" | "vertical";
  setCutTipo: (v: "horizontal" | "vertical") => void;
  cutSobra: string;
  setCutSobra: (v: string) => void;
  cutPad: string;
  setCutPad: (v: string) => void;
  cutInverter: boolean;
  setCutInverter: (v: boolean) => void;
  cutCidade: boolean;
  setCutCidade: (v: boolean) => void;
  cutSimulacao: CortadorSimulacao | null;
  cutSimulando: boolean;
  cutRodando: boolean;
  cutProgresso: number;
  cutLogs: string[];
  cutErro: string | null;
  selecionarGabaritoCorte: () => void;
  abrirNaAbaCortador: (itens: ExplorerItem[]) => void;
  executarCorteDireto: () => void;

  // Busca por Imagem
  modalBuscaImagem: boolean;
  setModalBuscaImagem: (v: boolean) => void;
  imgReferenciaPreview: string | null;
  setImgReferenciaPreview: (v: string | null) => void;
  buscandoImagem: boolean;
  executarBuscaPorImagem: (fonte: string) => void;
}

export function ExplorerModals(props: ExplorerModalsProps) {
  const {
    operando,
    modalNovaPasta,
    setModalNovaPasta,
    novaPastaNome,
    setNovaPastaNome,
    confirmarNovaPasta,
    modalRenomear,
    setModalRenomear,
    renomearNome,
    setRenomearNome,
    confirmarRenomear,
    modalExcluir,
    setModalExcluir,
    confirmarExcluir,
    modalCortar,
    setModalCortar,
    cutModo,
    setCutModo,
    cutGabarito,
    setCutGabarito,
    cutMedida,
    setCutMedida,
    cutMedidasLista,
    setCutMedidasLista,
    cutTipo,
    setCutTipo,
    cutSobra,
    setCutSobra,
    cutPad,
    setCutPad,
    cutInverter,
    setCutInverter,
    cutCidade,
    setCutCidade,
    cutSimulacao,
    cutSimulando,
    cutRodando,
    cutProgresso,
    cutLogs,
    cutErro,
    selecionarGabaritoCorte,
    abrirNaAbaCortador,
    executarCorteDireto,
    modalBuscaImagem,
    setModalBuscaImagem,
    imgReferenciaPreview,
    setImgReferenciaPreview,
    buscandoImagem,
    executarBuscaPorImagem,
  } = props;

  return (
    <>
      {/* Modal: Nova Pasta */}
      {modalNovaPasta && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalNovaPasta(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmarNovaPasta();
            }}
            className="w-full max-w-sm rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] text-xs font-mono font-bold">
              NOVA PASTA
            </div>
            <div className="p-4">
              <input
                type="text"
                autoFocus
                value={novaPastaNome}
                onChange={(e) => setNovaPastaNome(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full px-3 py-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => setModalNovaPasta(false)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                CANCELAR
              </button>
              <button
                type="submit"
                disabled={operando || !novaPastaNome.trim()}
                className="px-3 py-1.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold cursor-pointer disabled:opacity-40"
              >
                CRIAR
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Renomear */}
      {modalRenomear && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalRenomear(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmarRenomear();
            }}
            className="w-full max-w-sm rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] text-xs font-mono font-bold">
              RENOMEAR ITEM
            </div>
            <div className="p-4">
              <input
                type="text"
                autoFocus
                value={renomearNome}
                onChange={(e) => setRenomearNome(e.target.value)}
                onFocus={(e) => {
                  const dot = e.target.value.lastIndexOf(".");
                  if (!modalRenomear.eh_pasta && dot > 0) {
                    e.target.setSelectionRange(0, dot);
                  } else {
                    e.target.select();
                  }
                }}
                className="w-full px-3 py-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => setModalRenomear(null)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                CANCELAR
              </button>
              <button
                type="submit"
                disabled={operando || !renomearNome.trim()}
                className="px-3 py-1.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold cursor-pointer disabled:opacity-40"
              >
                SALVAR
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirmar Exclusão */}
      {modalExcluir && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalExcluir(null);
          }}
        >
          <div className="w-full max-w-md rounded border border-red-300 dark:border-red-900 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs font-mono font-bold text-red-700 dark:text-red-300">
              CONFIRMAR EXCLUSÃO PERMANENTE
            </div>
            <div className="p-4 space-y-2 text-xs">
              <p className="text-slate-700 dark:text-zinc-300">
                Tem certeza que deseja excluir permanentemente{" "}
                <b className="font-mono">{modalExcluir.length} item(ns)</b>? Esta ação não envia para a Lixeira.
              </p>
              <div className="max-h-32 overflow-y-auto rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-2 font-mono text-[11px] space-y-0.5">
                {modalExcluir.map((i) => (
                  <div key={i.caminho} className="truncate text-slate-600 dark:text-zinc-400">
                    {i.eh_pasta ? "[PASTA] " : ""}
                    {i.nome}
                  </div>
                ))}
              </div>
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => setModalExcluir(null)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                CANCELAR
              </button>
              <button
                type="button"
                autoFocus
                disabled={operando}
                onClick={confirmarExcluir}
                className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer disabled:opacity-40"
              >
                EXCLUIR AGORA
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cortar Painel(is) Direto pelo Explorer */}
      {modalCortar && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !cutRodando) setModalCortar(null);
          }}
        >
          <div className="w-full max-w-2xl rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-900 dark:text-zinc-100">
                <Scissors className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>CORTAR PAINÉIS SELECIONADOS ({modalCortar.length})</span>
              </div>
              <button
                type="button"
                disabled={cutRodando}
                onClick={() => setModalCortar(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              {cutErro && (
                <div className="px-3 py-2 rounded border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-mono text-[11px]">
                  ERRO // {cutErro}
                </div>
              )}

              {/* Seletor de Modo: Automático vs Medidas Personalizadas */}
              <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-zinc-900 p-0.5 rounded border border-slate-200 dark:border-zinc-800 font-mono">
                {(["Automático", "Medidas personalizadas"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={cutRodando}
                    onClick={() => setCutModo(m)}
                    className={`py-1.5 rounded text-xs cursor-pointer transition-colors ${
                      cutModo === m
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 font-bold shadow-2xs"
                        : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {m.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Gabarito */}
              <div className="space-y-1">
                <label className="block font-mono text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                  ARQUIVO DE GABARITO (COSTURA / MARCAÇÃO)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={cutGabarito}
                    disabled={cutRodando}
                    onChange={(e) => setCutGabarito(e.target.value)}
                    placeholder="Selecione o arquivo gabarito.tif / gabarito.png..."
                    className="flex-1 rounded border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    disabled={cutRodando}
                    onClick={selecionarGabaritoCorte}
                    className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 font-mono text-xs cursor-pointer"
                  >
                    PROCURAR
                  </button>
                </div>
              </div>

              {/* Parâmetros de Corte */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
                {cutModo === "Automático" ? (
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      LARGURA PLACA (cm)
                    </label>
                    <input
                      type="text"
                      value={cutMedida}
                      disabled={cutRodando}
                      onChange={(e) => setCutMedida(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                ) : (
                  <div className="col-span-2">
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      MEDIDAS DAS PLACAS (cm, sep. por vírgula)
                    </label>
                    <input
                      type="text"
                      value={cutMedidasLista}
                      disabled={cutRodando}
                      onChange={(e) => setCutMedidasLista(e.target.value)}
                      placeholder="Ex: 140, 150, 125"
                      className="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    ORIENTAÇÃO
                  </label>
                  <select
                    value={cutTipo}
                    disabled={cutRodando}
                    onChange={(e) => setCutTipo(e.target.value === "vertical" ? "vertical" : "horizontal")}
                    className="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    <option value="horizontal">horizontal</option>
                    <option value="vertical">vertical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    SOBREPOSIÇÃO (cm)
                  </label>
                  <input
                    type="text"
                    value={cutSobra}
                    disabled={cutRodando}
                    onChange={(e) => setCutSobra(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  />
                </div>

                {cutModo === "Automático" && (
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      PADDING (cm)
                    </label>
                    <input
                      type="text"
                      value={cutPad}
                      disabled={cutRodando}
                      onChange={(e) => setCutPad(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-[11px]">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={cutInverter}
                    disabled={cutRodando}
                    onChange={(e) => setCutInverter(e.target.checked)}
                    className="rounded accent-blue-600"
                  />
                  <span>Inverter corte (180°)</span>
                </label>

                {cutModo === "Automático" && (
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={cutCidade}
                      disabled={cutRodando}
                      onChange={(e) => setCutCidade(e.target.checked)}
                      className="rounded accent-blue-600"
                    />
                    <span>Escrever cidade na última placa</span>
                  </label>
                )}
              </div>

              {/* Simulação das Placas que serão geradas */}
              <div className="rounded border border-slate-200 dark:border-zinc-800 overflow-hidden">
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between font-mono text-[10px] font-bold text-slate-600 dark:text-zinc-400">
                  <span>
                    SIMULAÇÃO DE FATIAMENTO (AS PLACAS - P01, - P02 SERÃO SALVAS NESTA MESMA PASTA)
                  </span>
                  {cutSimulando && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />}
                </div>
                <div className="max-h-44 overflow-y-auto">
                  <table className="w-full text-left border-collapse font-mono text-[11px]">
                    <thead className="bg-slate-50/60 dark:bg-zinc-900/50 border-b border-slate-100 dark:border-zinc-800 text-[10px] text-slate-500">
                      <tr>
                        <th className="py-1.5 px-3">PAINEL</th>
                        <th className="py-1.5 px-2">DIMENSÃO (CORTE)</th>
                        <th className="py-1.5 px-2">DPI</th>
                        <th className="py-1.5 px-3">PLACAS GERADAS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/60">
                      {(cutSimulacao?.itens || []).map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-3 font-semibold text-slate-800 dark:text-zinc-200 truncate max-w-52">
                            {it.arquivo}
                          </td>
                          {it.erro ? (
                            <td colSpan={3} className="py-1.5 px-2 text-red-600 dark:text-red-400">
                              {it.erro}
                            </td>
                          ) : (
                            <>
                              <td className="py-1.5 px-2 tabular-nums text-slate-600 dark:text-zinc-300">
                                {it.largura_cm.toFixed(1)} × {it.altura_cm.toFixed(1)} cm
                              </td>
                              <td className="py-1.5 px-2 tabular-nums text-slate-500">{it.dpi}</td>
                              <td className="py-1.5 px-3 tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                                {it.n_placas}x ({it.placas_cm.join(" + ")} cm)
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Progresso e Logs quando estiver executando */}
              {(cutRodando || cutLogs.length > 0) && (
                <div className="space-y-2">
                  <div className="h-1.5 rounded bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-200"
                      style={{ width: `${cutProgresso}%` }}
                    />
                  </div>
                  <div className="max-h-28 overflow-y-auto rounded bg-slate-950 text-slate-200 p-2 font-mono text-[11px] space-y-0.5">
                    {cutLogs.map((l, idx) => (
                      <div key={idx}>{l}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between gap-2 text-xs font-mono">
              <button
                type="button"
                disabled={cutRodando}
                onClick={() => abrirNaAbaCortador(modalCortar)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 cursor-pointer disabled:opacity-40"
                title="Abrir estes arquivos na aba completa do Cortador de Painéis"
              >
                ABRIR NA ABA CORTADOR
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={cutRodando}
                  onClick={() => setModalCortar(null)}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                >
                  FECHAR
                </button>
                {cutRodando ? (
                  <button
                    type="button"
                    onClick={() => invoke("cortador_cancelar")}
                    className="px-4 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>CANCELAR</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={executarCorteDireto}
                    className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>EXECUTAR CORTE NESTA PASTA</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Busca Visual por Imagem (Similaridade / Reverse Search) */}
      {modalBuscaImagem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#121215] shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-mono text-xs font-bold text-slate-800 dark:text-zinc-100">
                  BUSCAR ARQUIVO POR IMAGEM DE REFERÊNCIA
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModalBuscaImagem(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 font-mono text-xs">
              <p className="text-slate-600 dark:text-zinc-400 text-[11px] leading-relaxed">
                Cole um <strong>print do WhatsApp (Ctrl+V)</strong>, arraste uma foto ou selecione uma imagem para localizar instantaneamente qual arquivo desta pasta corresponde a ela através de inteligência visual.
              </p>

              {/* Dropzone / Preview */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) {
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                      if (ev.target?.result) setImgReferenciaPreview(ev.target.result as string);
                    };
                    reader.readAsDataURL(f);
                  }
                }}
                className={`relative w-full h-48 rounded border-2 border-dashed flex flex-col items-center justify-center p-3 transition-colors ${
                  imgReferenciaPreview
                    ? "border-blue-500 bg-blue-50/20 dark:bg-blue-950/20"
                    : "border-slate-300 dark:border-zinc-700 bg-slate-50/50 dark:bg-zinc-900/50 hover:border-blue-400"
                }`}
              >
                {imgReferenciaPreview ? (
                  <div className="relative w-full h-full flex items-center justify-center">
                    <img
                      src={imgReferenciaPreview}
                      alt="Referência"
                      className="max-w-full max-h-full object-contain rounded shadow-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setImgReferenciaPreview(null)}
                      className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/80 text-white hover:bg-red-600 cursor-pointer"
                      title="Remover imagem"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-center text-slate-500 dark:text-zinc-400">
                    <Upload className="w-8 h-8 text-blue-500/70" />
                    <span className="font-semibold text-xs">Arraste uma foto aqui ou cole com Ctrl+V</span>
                    <span className="text-[10px] text-slate-400 dark:text-zinc-500">
                      Print do WhatsApp, JPEG, PNG, WEBP ou TIFF
                    </span>
                    <label className="mt-1 px-3 py-1 rounded bg-slate-200 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 text-[11px] cursor-pointer">
                      SELECIONAR ARQUIVO
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const reader = new FileReader();
                            reader.onload = (ev) => {
                              if (ev.target?.result) setImgReferenciaPreview(ev.target.result as string);
                            };
                            reader.readAsDataURL(f);
                          }
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between gap-2 font-mono text-xs">
              <button
                type="button"
                onClick={() => setModalBuscaImagem(false)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                CANCELAR
              </button>

              <button
                type="button"
                disabled={!imgReferenciaPreview || buscandoImagem}
                onClick={() => {
                  if (imgReferenciaPreview) executarBuscaPorImagem(imgReferenciaPreview);
                }}
                className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
              >
                {buscandoImagem ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>COMPARANDO ARQUIVOS...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5" />
                    <span>LOCALIZAR NA PASTA ATUAL</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

