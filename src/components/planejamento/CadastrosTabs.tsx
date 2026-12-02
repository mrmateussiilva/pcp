import { Check, Layers, Plus, Printer, Trash2, X } from "lucide-react";
import { SurfaceCard } from "../ui";
import { Impressora, PlanejamentoCadastros, Tecido, uid } from "./types";

interface CadastrosProps {
  cadDraft: PlanejamentoCadastros;
  setCadDraft: (next: PlanejamentoCadastros) => void;
  salvandoCad: boolean;
  salvarCadastros: () => void;
}

export function ImpressorasTab({
  cadDraft,
  setCadDraft,
  salvandoCad,
  salvarCadastros,
}: CadastrosProps) {
  return (
    <SurfaceCard
      header={
        <div className="flex items-center justify-between w-full font-mono text-[11px]">
          <span className="flex items-center gap-1.5 uppercase tracking-wider">
            <Printer className="w-3.5 h-3.5" />
            <span>Cadastro de Impressoras (velocidade em m/h)</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const nova: Impressora = {
                  id: uid("imp"),
                  nome: "Nova Impressora",
                  letra: "P",
                  largura_max_cm: 180,
                  modos: [{ id: uid("mod"), nome: "Produção", metros_hora: 40 }],
                  ativa: true,
                };
                setCadDraft({ ...cadDraft, impressoras: [...cadDraft.impressoras, nova] });
              }}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>NOVA IMPRESSORA</span>
            </button>
            <button
              type="button"
              disabled={salvandoCad}
              onClick={salvarCadastros}
              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{salvandoCad ? "SALVANDO..." : "SALVAR CADASTROS"}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="p-4 space-y-3 font-mono text-xs">
        {cadDraft.impressoras.map((imp, idx) => (
          <div
            key={imp.id}
            className="p-3 rounded border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/30 space-y-3"
          >
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">Nome</label>
                <input
                  type="text"
                  value={imp.nome}
                  onChange={(e) => {
                    const list = [...cadDraft.impressoras];
                    list[idx] = { ...imp, nome: e.target.value };
                    setCadDraft({ ...cadDraft, impressoras: list });
                  }}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
              </div>
              <div className="w-20">
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">Letra Lote</label>
                <input
                  type="text"
                  maxLength={1}
                  value={imp.letra}
                  onChange={(e) => {
                    const list = [...cadDraft.impressoras];
                    list[idx] = { ...imp, letra: e.target.value.toUpperCase() };
                    setCadDraft({ ...cadDraft, impressoras: list });
                  }}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-center font-bold uppercase"
                />
              </div>
              <div className="w-32">
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">Largura Máx (cm)</label>
                <input
                  type="number"
                  min="10"
                  value={imp.largura_max_cm}
                  onChange={(e) => {
                    const list = [...cadDraft.impressoras];
                    list[idx] = { ...imp, largura_max_cm: parseFloat(e.target.value) || 0 };
                    setCadDraft({ ...cadDraft, impressoras: list });
                  }}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 tabular-nums"
                />
              </div>
              <label className="h-8 px-2.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={imp.ativa}
                  onChange={(e) => {
                    const list = [...cadDraft.impressoras];
                    list[idx] = { ...imp, ativa: e.target.checked };
                    setCadDraft({ ...cadDraft, impressoras: list });
                  }}
                  className="accent-emerald-600"
                />
                <span>Ativa</span>
              </label>
              <button
                type="button"
                disabled={cadDraft.impressoras.length <= 1}
                onClick={() => {
                  setCadDraft({
                    ...cadDraft,
                    impressoras: cadDraft.impressoras.filter((x) => x.id !== imp.id),
                  });
                }}
                className="h-8 px-2 rounded border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30 cursor-pointer"
                title="Excluir impressora"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Modos de Velocidade (m/h) */}
            <div className="pl-2 border-l-2 border-slate-300 dark:border-zinc-700 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-slate-500 uppercase">
                <span>Modos de Velocidade (m/h)</span>
                <button
                  type="button"
                  onClick={() => {
                    const list = [...cadDraft.impressoras];
                    list[idx] = {
                      ...imp,
                      modos: [...imp.modos, { id: uid("mod"), nome: "Novo Modo", metros_hora: 35 }],
                    };
                    setCadDraft({ ...cadDraft, impressoras: list });
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  + ADICIONAR MODO
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {imp.modos.map((m, mIdx) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-1.5 p-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                  >
                    <input
                      type="text"
                      value={m.nome}
                      onChange={(e) => {
                        const list = [...cadDraft.impressoras];
                        const modos = [...imp.modos];
                        modos[mIdx] = { ...m, nome: e.target.value };
                        list[idx] = { ...imp, modos };
                        setCadDraft({ ...cadDraft, impressoras: list });
                      }}
                      className="w-28 h-6 px-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-transparent text-[11px]"
                    />
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={m.metros_hora}
                      onChange={(e) => {
                        const list = [...cadDraft.impressoras];
                        const modos = [...imp.modos];
                        modos[mIdx] = { ...m, metros_hora: parseFloat(e.target.value) || 0 };
                        list[idx] = { ...imp, modos };
                        setCadDraft({ ...cadDraft, impressoras: list });
                      }}
                      className="w-16 h-6 px-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-transparent text-right tabular-nums text-[11px] font-semibold"
                    />
                    <span className="text-[10px] text-slate-400">m/h</span>
                    {imp.modos.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const list = [...cadDraft.impressoras];
                          list[idx] = { ...imp, modos: imp.modos.filter((x) => x.id !== m.id) };
                          setCadDraft({ ...cadDraft, impressoras: list });
                        }}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}

export function TecidosTab({
  cadDraft,
  setCadDraft,
  salvandoCad,
  salvarCadastros,
}: CadastrosProps) {
  return (
    <SurfaceCard
      header={
        <div className="flex items-center justify-between w-full font-mono text-[11px]">
          <span className="flex items-center gap-1.5 uppercase tracking-wider">
            <Layers className="w-3.5 h-3.5" />
            <span>Cadastro de Tecidos</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const novo: Tecido = {
                  id: uid("tec"),
                  nome: "Novo Tecido",
                  largura_util_cm: 160,
                  metros_por_rolo: 100,
                  encolhimento_pct: 0,
                  velocidade_calandra_m_min: 2.0,
                  observacao: "",
                };
                setCadDraft({ ...cadDraft, tecidos: [...cadDraft.tecidos, novo] });
              }}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>NOVO TECIDO</span>
            </button>
            <button
              type="button"
              disabled={salvandoCad}
              onClick={salvarCadastros}
              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{salvandoCad ? "SALVANDO..." : "SALVAR CADASTROS"}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse font-mono text-xs">
          <thead className="bg-slate-50 dark:bg-zinc-900/60 border-b border-slate-200 dark:border-zinc-800 text-[10px] uppercase text-slate-500 dark:text-zinc-400">
            <tr>
              <th className="py-2 pl-3 pr-2">Nome do Tecido</th>
              <th className="py-2 px-2 w-28">Larg. Útil (cm)</th>
              <th className="py-2 px-2 w-28">Metros/Rolo</th>
              <th className="py-2 px-2 w-28">Encolhim. (%)</th>
              <th className="py-2 px-2 w-32">Calandra (m/min)</th>
              <th className="py-2 px-2">Observação</th>
              <th className="py-2 pl-1 pr-3 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/60">
            {cadDraft.tecidos.map((tec, idx) => (
              <tr key={tec.id}>
                <td className="py-2 pl-3 pr-2">
                  <input
                    type="text"
                    value={tec.nome}
                    onChange={(e) => {
                      const list = [...cadDraft.tecidos];
                      list[idx] = { ...tec, nome: e.target.value };
                      setCadDraft({ ...cadDraft, tecidos: list });
                    }}
                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                </td>
                <td className="py-2 px-2">
                  <input
                    type="number"
                    min="10"
                    value={tec.largura_util_cm}
                    onChange={(e) => {
                      const list = [...cadDraft.tecidos];
                      list[idx] = { ...tec, largura_util_cm: parseFloat(e.target.value) || 0 };
                      setCadDraft({ ...cadDraft, tecidos: list });
                    }}
                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 tabular-nums text-right"
                  />
                </td>
                <td className="py-2 px-2">
                  <input
                    type="number"
                    min="1"
                    value={tec.metros_por_rolo}
                    onChange={(e) => {
                      const list = [...cadDraft.tecidos];
                      list[idx] = { ...tec, metros_por_rolo: parseFloat(e.target.value) || 0 };
                      setCadDraft({ ...cadDraft, tecidos: list });
                    }}
                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 tabular-nums text-right"
                  />
                </td>
                <td className="py-2 px-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={tec.encolhimento_pct}
                    onChange={(e) => {
                      const list = [...cadDraft.tecidos];
                      list[idx] = { ...tec, encolhimento_pct: parseFloat(e.target.value) || 0 };
                      setCadDraft({ ...cadDraft, tecidos: list });
                    }}
                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 tabular-nums text-right"
                  />
                </td>
                <td className="py-2 px-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={tec.velocidade_calandra_m_min}
                    onChange={(e) => {
                      const list = [...cadDraft.tecidos];
                      list[idx] = {
                        ...tec,
                        velocidade_calandra_m_min: parseFloat(e.target.value) || 0,
                      };
                      setCadDraft({ ...cadDraft, tecidos: list });
                    }}
                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 tabular-nums text-right"
                  />
                </td>
                <td className="py-2 px-2">
                  <input
                    type="text"
                    value={tec.observacao}
                    onChange={(e) => {
                      const list = [...cadDraft.tecidos];
                      list[idx] = { ...tec, observacao: e.target.value };
                      setCadDraft({ ...cadDraft, tecidos: list });
                    }}
                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                </td>
                <td className="py-2 pl-1 pr-3 text-right">
                  <button
                    type="button"
                    disabled={cadDraft.tecidos.length <= 1}
                    onClick={() => {
                      setCadDraft({
                        ...cadDraft,
                        tecidos: cadDraft.tecidos.filter((x) => x.id !== tec.id),
                      });
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    title="Excluir tecido"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SurfaceCard>
  );
}

