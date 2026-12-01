import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ClipboardCopy,
  Copy,
  Layers,
  Plus,
  Printer,
  RotateCw,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { PageHeader, StatCard, SurfaceCard } from "../components/ui";
import { usePageShortcuts } from "../hooks/useShortcuts";

// ============================================================================
// Tipos espelhando src-tauri/src/core/planejamento.rs
// ============================================================================

interface ModoVelocidade {
  id: string;
  nome: string;
  metros_hora: number;
}

interface Impressora {
  id: string;
  nome: string;
  letra: string;
  largura_max_cm: number;
  modos: ModoVelocidade[];
  ativa: boolean;
}

interface Tecido {
  id: string;
  nome: string;
  largura_util_cm: number;
  metros_por_rolo: number;
  encolhimento_pct: number;
  velocidade_calandra_m_min: number;
  observacao: string;
}

interface PlanejamentoCadastros {
  impressoras: Impressora[];
  tecidos: Tecido[];
}

type ModoItem = "pecas" | "metros";

interface ItemPlano {
  id: string;
  descricao: string;
  tecido_id: string;
  modo: ModoItem;
  largura_cm: number;
  altura_cm: number;
  quantidade: number;
  metros_corridos: number;
  nao_girar: boolean;
}

interface PlanoProducao {
  id: string;
  nome: string;
  criado_em: string;
  atualizado_em: string;
  impressora_id: string;
  modo_id: string;
  margem_cm: number;
  hora_inicio: string;
  itens: ItemPlano[];
}

interface ItemCalculado {
  id: string;
  descricao: string;
  tecido_id: string;
  tecido_nome: string;
  modo: ModoItem;
  largura_util_cm: number;
  pecas_por_linha: number;
  linhas: number;
  girado: boolean;
  lado_transversal_cm: number;
  lado_longitudinal_cm: number;
  sobra_lateral_cm: number;
  aproveitamento_pct: number;
  metros_impressao: number;
  metros_tecido: number;
  encolhimento_pct: number;
  rolos_item: number;
  tempo_impressao_min: number;
  tempo_calandra_min: number;
  erro: string | null;
}

interface ResumoTecido {
  tecido_id: string;
  tecido_nome: string;
  largura_util_cm: number;
  metros_impressao: number;
  metros_tecido: number;
  metros_por_rolo: number;
  rolos_necessarios: number;
  tempo_calandra_min: number;
}

interface ResultadoPlano {
  impressora_nome: string;
  impressora_letra: string;
  modo_nome: string;
  velocidade_impressao_m_h: number;
  margem_cm: number;
  itens: ItemCalculado[];
  total_pecas: number;
  total_metros_impressao: number;
  total_metros_tecido: number;
  total_rolos: number;
  total_tempo_impressao_min: number;
  total_tempo_calandra_min: number;
  previsao_termino_impressao: string;
  previsao_termino_calandra: string;
  resumo_por_tecido: ResumoTecido[];
  tem_erros: boolean;
}

interface EnvioCalandragemResultado {
  lote: string;
  bloco: string;
  enviado_notepad: boolean;
  aviso: string | null;
}

type AbaAtiva = "plano" | "impressoras" | "tecidos";

// ============================================================================
// Utilitários
// ============================================================================

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatMin(min: number): string {
  if (!isFinite(min) || min <= 0) return "0min";
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}min`;
  return `${h}h${m.toString().padStart(2, "0")}`;
}

function formatNum(v: number, casas = 2): string {
  return v.toFixed(casas).replace(".", ",");
}

function hojeFormatado(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `Plano ${dd}/${mm}/${yyyy}`;
}

function criarPlanoVazio(cad: PlanejamentoCadastros): PlanoProducao {
  const imp = cad.impressoras.find((i) => i.ativa) ?? cad.impressoras[0];
  const modo = imp?.modos[0];
  return {
    id: uid("pln"),
    nome: hojeFormatado(),
    criado_em: "",
    atualizado_em: "",
    impressora_id: imp?.id ?? "",
    modo_id: modo?.id ?? "",
    margem_cm: 2.0,
    hora_inicio: "08:00",
    itens: [],
  };
}

// ============================================================================
// Componente: Prévia Visual do Encaixe no Rolo (SVG)
// ============================================================================

function EncaixePreviewSvg({
  item,
  margemCm,
}: {
  item: ItemCalculado | null;
  margemCm: number;
}) {
  if (!item) {
    return (
      <div className="h-40 flex items-center justify-center text-xs font-mono text-slate-400 dark:text-zinc-500">
        Selecione um item na tabela para visualizar o encaixe no rolo.
      </div>
    );
  }

  if (item.erro) {
    return (
      <div className="h-40 flex flex-col items-center justify-center gap-1.5 text-xs font-mono text-red-600 dark:text-red-400 px-4 text-center">
        <AlertTriangle className="w-5 h-5" />
        <span>{item.erro}</span>
      </div>
    );
  }

  if (item.modo === "metros") {
    return (
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-zinc-400">
          <span>MODO CORRIDO • {item.tecido_nome}</span>
          <span className="tabular-nums">LARGURA ÚTIL {item.largura_util_cm} cm</span>
        </div>
        <svg viewBox="0 0 360 96" className="w-full h-24 rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950">
          <rect x="12" y="14" width="336" height="68" rx="3" className="fill-blue-500/15 stroke-blue-600 dark:stroke-blue-400" strokeWidth="1.5" />
          <text x="180" y="45" textAnchor="middle" className="fill-slate-800 dark:fill-zinc-200 font-mono text-[11px] font-semibold">
            {item.descricao || item.tecido_nome}
          </text>
          <text x="180" y="63" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px]">
            {formatNum(item.metros_impressao)} m corridos (tecido: {formatNum(item.metros_tecido)} m)
          </text>
        </svg>
      </div>
    );
  }

  const svgW = 360;
  const padX = 14;
  const rollW = svgW - padX * 2;
  const scale = item.largura_util_cm > 0 ? rollW / item.largura_util_cm : 1;
  const pieceW = item.lado_transversal_cm * scale;
  const gapPx = margemCm * scale;
  const pieceH = Math.max(26, Math.min(54, item.lado_longitudinal_cm * scale * 0.55));
  const rowsToShow = Math.min(2, Math.max(1, item.linhas));
  const svgH = 26 + rowsToShow * (pieceH + 6) + 18;
  const usedW = item.pecas_por_linha * pieceW + Math.max(0, item.pecas_por_linha - 1) * gapPx;
  const sobraW = Math.max(0, rollW - usedW);

  return (
    <div className="p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-zinc-400">
        <span>
          {item.pecas_por_linha} pç/linha × {item.linhas} linhas {item.girado ? "(90°)" : "(normal)"}
        </span>
        <span className="tabular-nums">
          Aproveit.: <strong className="text-slate-900 dark:text-zinc-100">{formatNum(item.aproveitamento_pct, 1)}%</strong> • Sobra: {formatNum(item.sobra_lateral_cm, 1)} cm
        </span>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950"
      >
        {/* Régua da largura útil */}
        <line x1={padX} y1="12" x2={padX + rollW} y2="12" className="stroke-slate-400 dark:stroke-zinc-600" strokeWidth="1" />
        <text x={svgW / 2} y="10" textAnchor="middle" className="fill-slate-500 dark:fill-zinc-400 font-mono text-[9px]">
          Largura útil: {item.largura_util_cm} cm (margem {margemCm} cm)
        </text>

        {/* Área do rolo */}
        <rect
          x={padX}
          y="18"
          width={rollW}
          height={rowsToShow * (pieceH + 6) + 4}
          className="fill-white dark:fill-zinc-900 stroke-slate-300 dark:stroke-zinc-700"
          strokeWidth="1"
        />

        {/* Sobra lateral */}
        {sobraW > 2 && (
          <rect
            x={padX + usedW}
            y="18"
            width={sobraW}
            height={rowsToShow * (pieceH + 6) + 4}
            className="fill-amber-500/10"
          />
        )}

        {/* Peças encaixadas */}
        {Array.from({ length: rowsToShow }).map((_, rowIdx) => {
          const y = 21 + rowIdx * (pieceH + 6);
          return Array.from({ length: item.pecas_por_linha }).map((__, colIdx) => {
            const x = padX + colIdx * (pieceW + gapPx);
            return (
              <g key={`${rowIdx}-${colIdx}`}>
                <rect
                  x={x}
                  y={y}
                  width={Math.max(4, pieceW)}
                  height={pieceH}
                  rx="2"
                  className="fill-blue-500/20 stroke-blue-600 dark:stroke-blue-400"
                  strokeWidth="1.2"
                />
                {pieceW >= 42 && (
                  <text
                    x={x + pieceW / 2}
                    y={y + pieceH / 2 + 3}
                    textAnchor="middle"
                    className="fill-blue-900 dark:fill-blue-200 font-mono text-[9px] font-semibold"
                  >
                    {item.lado_transversal_cm}×{item.lado_longitudinal_cm}
                  </text>
                )}
              </g>
            );
          });
        })}

        {item.linhas > rowsToShow && (
          <text
            x={svgW / 2}
            y={svgH - 4}
            textAnchor="middle"
            className="fill-slate-400 dark:fill-zinc-500 font-mono text-[9px]"
          >
            … +{item.linhas - rowsToShow} linhas ({formatNum(item.metros_impressao)} m no total)
          </text>
        )}
      </svg>
    </div>
  );
}

// ============================================================================
// Página Principal: Planejamento de Produção (PLN-07)
// ============================================================================

export function PlanejamentoPage() {
  const [aba, setAba] = useState<AbaAtiva>("plano");
  const [cadastros, setCadastros] = useState<PlanejamentoCadastros | null>(null);
  const [planosSalvos, setPlanosSalvos] = useState<PlanoProducao[]>([]);
  const [plano, setPlano] = useState<PlanoProducao | null>(null);
  const [resultado, setResultado] = useState<ResultadoPlano | null>(null);
  const [itemSelId, setItemSelId] = useState<string | null>(null);
  const [loteManual, setLoteManual] = useState("");
  const [toast, setToast] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Formulário de entrada rápida
  const [fDesc, setFDesc] = useState("");
  const [fTecidoId, setFTecidoId] = useState("");
  const [fModo, setFModo] = useState<ModoItem>("pecas");
  const [fLarg, setFLarg] = useState("140");
  const [fAlt, setFAlt] = useState("120");
  const [fQtd, setFQtd] = useState("10");
  const [fMetros, setFMetros] = useState("50");
  const [fNaoGirar, setFNaoGirar] = useState(false);
  const descInputRef = useRef<HTMLInputElement>(null);

  // Rascunho de cadastros para edição nas abas Impressoras e Tecidos
  const [cadDraft, setCadDraft] = useState<PlanejamentoCadastros | null>(null);
  const [salvandoCad, setSalvandoCad] = useState(false);

  const notify = useCallback((tipo: "ok" | "erro", texto: string) => {
    setToast({ tipo, texto });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Carregamento inicial
  useEffect(() => {
    (async () => {
      try {
        const [cad, salvos] = await Promise.all([
          invoke<PlanejamentoCadastros>("planejamento_get_cadastros"),
          invoke<PlanoProducao[]>("planejamento_listar_planos"),
        ]);
        setCadastros(cad);
        setCadDraft(cad);
        setPlanosSalvos(salvos);
        setFTecidoId(cad.tecidos[0]?.id ?? "");
        if (salvos.length > 0) {
          setPlano(salvos[0]);
          setItemSelId(salvos[0].itens[0]?.id ?? null);
        } else {
          setPlano(criarPlanoVazio(cad));
        }
      } catch (e) {
        notify("erro", `Erro ao carregar planejamento: ${e}`);
      }
    })();
  }, [notify]);

  // Recalcula automaticamente via Rust sempre que plano ou cadastros mudam
  useEffect(() => {
    if (!plano || !cadastros) return;
    let cancelado = false;
    invoke<ResultadoPlano>("planejamento_calcular", { plano })
      .then((res) => {
        if (!cancelado) setResultado(res);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [plano, cadastros]);

  const impressoraAtual = useMemo(() => {
    if (!cadastros || !plano) return null;
    return cadastros.impressoras.find((i) => i.id === plano.impressora_id) ?? cadastros.impressoras[0] ?? null;
  }, [cadastros, plano]);

  const itemSelCalculado = useMemo(() => {
    if (!resultado) return null;
    if (itemSelId) {
      return resultado.itens.find((i) => i.id === itemSelId) ?? resultado.itens[0] ?? null;
    }
    return resultado.itens[0] ?? null;
  }, [resultado, itemSelId]);

  // ── Ações do Plano ──────────────────────────────────────────────────────────

  const adicionarItem = useCallback(() => {
    if (!plano || !cadastros) return;
    const tecidoId = fTecidoId || cadastros.tecidos[0]?.id || "";
    const tec = cadastros.tecidos.find((t) => t.id === tecidoId);

    if (fModo === "pecas") {
      const larg = parseFloat(fLarg.replace(",", "."));
      const alt = parseFloat(fAlt.replace(",", "."));
      const qtd = parseInt(fQtd, 10);
      if (!(larg > 0) || !(alt > 0) || !(qtd > 0)) {
        notify("erro", "Informe largura, altura e quantidade maiores que zero.");
        return;
      }
      const novo: ItemPlano = {
        id: uid("it"),
        descricao: fDesc.trim() || `${tec?.nome ?? "Item"} ${larg}x${alt}`,
        tecido_id: tecidoId,
        modo: "pecas",
        largura_cm: larg,
        altura_cm: alt,
        quantidade: qtd,
        metros_corridos: 0,
        nao_girar: fNaoGirar,
      };
      setPlano({ ...plano, itens: [...plano.itens, novo] });
      setItemSelId(novo.id);
    } else {
      const m = parseFloat(fMetros.replace(",", "."));
      if (!(m > 0)) {
        notify("erro", "Informe metros corridos maiores que zero.");
        return;
      }
      const novo: ItemPlano = {
        id: uid("it"),
        descricao: fDesc.trim() || `${tec?.nome ?? "Tecido"} corrido`,
        tecido_id: tecidoId,
        modo: "metros",
        largura_cm: 0,
        altura_cm: 0,
        quantidade: 0,
        metros_corridos: m,
        nao_girar: false,
      };
      setPlano({ ...plano, itens: [...plano.itens, novo] });
      setItemSelId(novo.id);
    }

    setFDesc("");
    descInputRef.current?.focus();
  }, [plano, cadastros, fTecidoId, fModo, fLarg, fAlt, fQtd, fMetros, fDesc, fNaoGirar, notify]);

  const atualizarItem = useCallback((id: string, patch: Partial<ItemPlano>) => {
    setPlano((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        itens: prev.itens.map((it) => (it.id === id ? { ...it, ...patch } : it)),
      };
    });
  }, []);

  const removerItem = useCallback((id: string) => {
    setPlano((prev) => {
      if (!prev) return prev;
      return { ...prev, itens: prev.itens.filter((it) => it.id !== id) };
    });
    setItemSelId((cur) => (cur === id ? null : cur));
  }, []);

  const salvarPlanoAtual = useCallback(async () => {
    if (!plano) return;
    try {
      const salvo = await invoke<PlanoProducao>("planejamento_salvar_plano", { plano });
      setPlano(salvo);
      const lista = await invoke<PlanoProducao[]>("planejamento_listar_planos");
      setPlanosSalvos(lista);
      notify("ok", `Plano "${salvo.nome}" salvo.`);
    } catch (e) {
      notify("erro", `Erro ao salvar plano: ${e}`);
    }
  }, [plano, notify]);

  const duplicarPlanoAtual = useCallback(() => {
    if (!plano) return;
    const copia: PlanoProducao = {
      ...plano,
      id: uid("pln"),
      nome: `${plano.nome} (cópia)`,
      criado_em: "",
      atualizado_em: "",
      itens: plano.itens.map((it) => ({ ...it, id: uid("it") })),
    };
    setPlano(copia);
    notify("ok", "Plano duplicado em memória. Salve (Ctrl+S) para persistir.");
  }, [plano, notify]);

  const limparPlano = useCallback(() => {
    if (!plano) return;
    setPlano({ ...plano, itens: [] });
    setItemSelId(null);
  }, [plano]);

  const novoPlano = useCallback(() => {
    if (!cadastros) return;
    setPlano(criarPlanoVazio(cadastros));
    setItemSelId(null);
    setLoteManual("");
  }, [cadastros]);

  const excluirPlanoSalvo = useCallback(
    async (id: string) => {
      try {
        await invoke("planejamento_excluir_plano", { id });
        const lista = await invoke<PlanoProducao[]>("planejamento_listar_planos");
        setPlanosSalvos(lista);
        if (plano?.id === id && cadastros) {
          setPlano(lista[0] ?? criarPlanoVazio(cadastros));
        }
        notify("ok", "Plano removido.");
      } catch (e) {
        notify("erro", `Erro ao excluir plano: ${e}`);
      }
    },
    [plano, cadastros, notify]
  );

  const copiarResumo = useCallback(async () => {
    if (!plano || !resultado) return;
    const linhas = [
      `${plano.nome} — ${resultado.impressora_nome} (${resultado.modo_nome}, ${resultado.velocidade_impressao_m_h} m/h)`,
      `Total impressão: ${formatNum(resultado.total_metros_impressao)} m (${formatMin(resultado.total_tempo_impressao_min)}, término ${resultado.previsao_termino_impressao})`,
      `Total tecido: ${formatNum(resultado.total_metros_tecido)} m • ${resultado.total_rolos} rolo(s) • Calandra: ${formatMin(resultado.total_tempo_calandra_min)}`,
      "",
      ...resultado.itens.map((it) => {
        const det =
          it.modo === "pecas"
            ? `${it.pecas_por_linha}/linha, ${it.linhas} linhas${it.girado ? " [90°]" : ""}`
            : "corrido";
        return `- ${it.descricao} (${it.tecido_nome}): ${formatNum(it.metros_tecido)} m [${det}]`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(linhas.join("\n"));
      notify("ok", "Resumo copiado para a área de transferência.");
    } catch {
      notify("erro", "Não foi possível copiar para a área de transferência.");
    }
  }, [plano, resultado, notify]);

  const enviarParaCalandragem = useCallback(async () => {
    if (!plano || enviando) return;
    setEnviando(true);
    try {
      const res = await invoke<EnvioCalandragemResultado>("planejamento_enviar_calandragem", {
        plano,
        loteManual: loteManual.trim() || null,
      });
      if (res.enviado_notepad) {
        notify("ok", `Lote ${res.lote} enviado para a fila da Calandragem via Notepad.`);
        setLoteManual("");
      } else {
        await navigator.clipboard.writeText(res.bloco).catch(() => {});
        notify("ok", res.aviso ?? `Bloco ${res.lote} copiado para a área de transferência.`);
      }
    } catch (e) {
      notify("erro", String(e));
    } finally {
      setEnviando(false);
    }
  }, [plano, loteManual, enviando, notify]);

  // ── Ações de Cadastros ──────────────────────────────────────────────────────

  const salvarCadastros = useCallback(async () => {
    if (!cadDraft) return;
    setSalvandoCad(true);
    try {
      const salvo = await invoke<PlanejamentoCadastros>("planejamento_salvar_cadastros", {
        cadastros: cadDraft,
      });
      setCadastros(salvo);
      setCadDraft(salvo);
      notify("ok", "Cadastros salvos com sucesso.");
    } catch (e) {
      notify("erro", String(e));
    } finally {
      setSalvandoCad(false);
    }
  }, [cadDraft, notify]);

  // ── Atalhos de Teclado ──────────────────────────────────────────────────────

  usePageShortcuts(
    useMemo(
      () => [
        {
          id: "pln-add",
          combo: "ctrl+enter",
          keys: "Ctrl+Enter",
          label: "Adicionar item ao plano",
          action: () => {
            if (aba === "plano") adicionarItem();
          },
        },
        {
          id: "pln-save",
          combo: "ctrl+s",
          keys: "Ctrl+S",
          label: "Salvar plano ou cadastros",
          action: () => {
            if (aba === "plano") salvarPlanoAtual();
            else salvarCadastros();
          },
        },
        {
          id: "pln-send",
          combo: "ctrl+shift+enter",
          keys: "Ctrl+Shift+Enter",
          label: "Enviar para Calandragem",
          action: () => {
            if (aba === "plano") enviarParaCalandragem();
          },
        },
        {
          id: "pln-clear",
          combo: "ctrl+l",
          keys: "Ctrl+L",
          label: "Limpar itens do plano",
          action: () => {
            if (aba === "plano") limparPlano();
          },
        },
        {
          id: "pln-tab-1",
          combo: "alt+1",
          keys: "Alt+1",
          label: "Aba Plano",
          action: () => setAba("plano"),
        },
        {
          id: "pln-tab-2",
          combo: "alt+2",
          keys: "Alt+2",
          label: "Aba Impressoras",
          action: () => setAba("impressoras"),
        },
        {
          id: "pln-tab-3",
          combo: "alt+3",
          keys: "Alt+3",
          label: "Aba Tecidos",
          action: () => setAba("tecidos"),
        },
        {
          id: "pln-del",
          combo: "delete",
          keys: "Del",
          label: "Remover item selecionado",
          allowInInput: false,
          action: () => {
            if (aba === "plano" && itemSelId) removerItem(itemSelId);
          },
        },
      ],
      [aba, adicionarItem, salvarPlanoAtual, salvarCadastros, enviarParaCalandragem, limparPlano, itemSelId, removerItem]
    )
  );

  if (!cadastros || !plano || !cadDraft) {
    return (
      <div className="p-6 text-xs font-mono text-slate-500 dark:text-zinc-400">
        Carregando módulo de Planejamento de Produção...
      </div>
    );
  }

  return (
    <div className="p-5 space-y-4 max-w-[1600px] mx-auto">
      <PageHeader
        icon={<CalendarClock className="w-4 h-4" />}
        title="Planejamento de Produção"
        badge="PLN-07 • CALC"
        subtitle="Cálculo de metragem, encaixe por largura útil, tempo de impressão (m/h), tempo de calandra e envio para fila."
        right={
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-900 p-0.5 rounded border border-slate-200 dark:border-zinc-800 font-mono text-[11px]">
            {(
              [
                ["plano", "PLANO [Alt+1]"],
                ["impressoras", `IMPRESSORAS (${cadastros.impressoras.length}) [Alt+2]`],
                ["tecidos", `TECIDOS (${cadastros.tecidos.length}) [Alt+3]`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAba(key)}
                className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                  aba === key
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 font-semibold shadow-2xs"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* Toast operacional */}
      {toast && (
        <div
          className={`px-3.5 py-2 rounded border text-xs font-mono flex items-center justify-between ${
            toast.tipo === "erro"
              ? "bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-900 text-red-700 dark:text-red-300"
              : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <span>{toast.texto}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* ABA 1: PLANO DE PRODUÇÃO                                             */}
      {/* ==================================================================== */}
      {aba === "plano" && (
        <div className="space-y-4">
          {/* Cabeçalho do Plano + Seleção de Impressora / Modo / Planos Salvos */}
          <SurfaceCard
            header={
              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                <span className="font-mono text-[11px] uppercase tracking-wider">
                  Configuração do Plano
                </span>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  <select
                    value={planosSalvos.some((p) => p.id === plano.id) ? plano.id : ""}
                    onChange={(e) => {
                      const found = planosSalvos.find((p) => p.id === e.target.value);
                      if (found) {
                        setPlano(found);
                        setItemSelId(found.itens[0]?.id ?? null);
                      }
                    }}
                    className="h-7 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-800 dark:text-zinc-200 text-[11px]"
                    title="Carregar plano salvo"
                  >
                    <option value="">Planos salvos ({planosSalvos.length})...</option>
                    {planosSalvos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome} ({p.itens.length} itens)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={novoPlano}
                    className="h-7 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                    title="Criar novo plano em branco"
                  >
                    NOVO
                  </button>
                  <button
                    type="button"
                    onClick={salvarPlanoAtual}
                    className="h-7 px-2.5 rounded border border-slate-900 dark:border-zinc-200 bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Salvar plano (Ctrl+S)"
                  >
                    <Save className="w-3 h-3" />
                    <span>SALVAR</span>
                  </button>
                  <button
                    type="button"
                    onClick={duplicarPlanoAtual}
                    className="h-7 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 cursor-pointer"
                    title="Duplicar plano"
                  >
                    <Copy className="w-3 h-3" />
                    <span>DUPLICAR</span>
                  </button>
                  {planosSalvos.some((p) => p.id === plano.id) && (
                    <button
                      type="button"
                      onClick={() => excluirPlanoSalvo(plano.id)}
                      className="h-7 px-2 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 cursor-pointer"
                      title="Excluir este plano salvo"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            }
          >
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 font-mono text-xs">
              <div className="col-span-2 sm:col-span-1 lg:col-span-2">
                <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                  Nome do Plano
                </label>
                <input
                  type="text"
                  value={plano.nome}
                  onChange={(e) => setPlano({ ...plano, nome: e.target.value })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                  Impressora
                </label>
                <select
                  value={plano.impressora_id}
                  onChange={(e) => {
                    const novaImp = cadastros.impressoras.find((i) => i.id === e.target.value);
                    setPlano({
                      ...plano,
                      impressora_id: e.target.value,
                      modo_id: novaImp?.modos[0]?.id ?? "",
                    });
                  }}
                  className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                >
                  {cadastros.impressoras
                    .filter((i) => i.ativa || i.id === plano.impressora_id)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        [{i.letra}] {i.nome} ({i.largura_max_cm}cm)
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                  Modo de Velocidade
                </label>
                <select
                  value={plano.modo_id}
                  onChange={(e) => setPlano({ ...plano, modo_id: e.target.value })}
                  className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                >
                  {(impressoraAtual?.modos ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} ({m.metros_hora} m/h)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                  Margem (cm)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={plano.margem_cm}
                  onChange={(e) =>
                    setPlano({ ...plano, margem_cm: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                  Hora Início
                </label>
                <input
                  type="time"
                  value={plano.hora_inicio}
                  onChange={(e) => setPlano({ ...plano, hora_inicio: e.target.value })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 tabular-nums"
                />
              </div>
            </div>
          </SurfaceCard>

          {/* KPIs */}
          {resultado && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                label={`Impressão (${resultado.impressora_nome} • ${resultado.velocidade_impressao_m_h} m/h)`}
                value={formatNum(resultado.total_metros_impressao)}
                unit="m"
                tone="blue"
              />
              <StatCard
                label={`Tecido (c/ encolhimento) • ${resultado.total_rolos} rolo(s)`}
                value={formatNum(resultado.total_metros_tecido)}
                unit="m"
                tone="emerald"
              />
              <StatCard
                label={`Tempo Impressão • Término ${resultado.previsao_termino_impressao}`}
                value={formatMin(resultado.total_tempo_impressao_min)}
                tone="amber"
              />
              <StatCard
                label={`Tempo Calandra • Término ${resultado.previsao_termino_calandra}`}
                value={formatMin(resultado.total_tempo_calandra_min)}
                tone="zinc"
              />
            </div>
          )}

          {/* Grade principal: Esquerda (Entrada rápida + Tabela) | Direita (Totais + Prévia SVG + Ações) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Coluna Esquerda (8 cols) */}
            <div className="xl:col-span-8 space-y-4">
              {/* Entrada Rápida */}
              <SurfaceCard
                header={
                  <div className="flex items-center justify-between w-full font-mono text-[11px]">
                    <span className="uppercase tracking-wider">Entrada Rápida</span>
                    <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-zinc-800 p-0.5 rounded">
                      <button
                        type="button"
                        onClick={() => setFModo("pecas")}
                        className={`px-2 py-0.5 rounded cursor-pointer ${
                          fModo === "pecas"
                            ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 font-semibold"
                            : "text-slate-600 dark:text-zinc-400"
                        }`}
                      >
                        PEÇAS (L×A)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFModo("metros")}
                        className={`px-2 py-0.5 rounded cursor-pointer ${
                          fModo === "metros"
                            ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 font-semibold"
                            : "text-slate-600 dark:text-zinc-400"
                        }`}
                      >
                        METROS CORRIDOS
                      </button>
                    </div>
                  </div>
                }
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    adicionarItem();
                  }}
                  className="p-3 flex flex-wrap items-end gap-2 font-mono text-xs"
                >
                  <div className="flex-1 min-w-[160px]">
                    <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                      Descrição
                    </label>
                    <input
                      ref={descInputRef}
                      type="text"
                      value={fDesc}
                      onChange={(e) => setFDesc(e.target.value)}
                      placeholder={fModo === "pecas" ? "Ex: Canga 140x120" : "Ex: Tecido Córdoba"}
                      className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                    />
                  </div>

                  <div className="w-36">
                    <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                      Tecido
                    </label>
                    <select
                      value={fTecidoId}
                      onChange={(e) => setFTecidoId(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                    >
                      {cadastros.tecidos.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome} ({t.largura_util_cm}cm)
                        </option>
                      ))}
                    </select>
                  </div>

                  {fModo === "pecas" ? (
                    <>
                      <div className="w-20">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                          Larg (cm)
                        </label>
                        <input
                          type="text"
                          value={fLarg}
                          onChange={(e) => setFLarg(e.target.value)}
                          className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 tabular-nums"
                        />
                      </div>
                      <div className="w-20">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                          Alt (cm)
                        </label>
                        <input
                          type="text"
                          value={fAlt}
                          onChange={(e) => setFAlt(e.target.value)}
                          className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 tabular-nums"
                        />
                      </div>
                      <div className="w-20">
                        <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                          Qtd
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={fQtd}
                          onChange={(e) => setFQtd(e.target.value)}
                          className="w-full h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 tabular-nums"
                        />
                      </div>
                      <label className="h-8 px-2 rounded border border-slate-200 dark:border-zinc-800 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-zinc-400 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={fNaoGirar}
                          onChange={(e) => setFNaoGirar(e.target.checked)}
                          className="accent-blue-600"
                        />
                        <span>Não girar</span>
                      </label>
                    </>
                  ) : (
                    <div className="w-28">
                      <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                        Metros (m)
                      </label>
                      <input
                        type="text"
                        value={fMetros}
                        onChange={(e) => setFMetros(e.target.value)}
                        className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 tabular-nums"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    className="h-8 px-3 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Adicionar ao plano (Enter / Ctrl+Enter)"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ADICIONAR</span>
                  </button>
                </form>
              </SurfaceCard>

              {/* Tabela de Itens do Plano */}
              <SurfaceCard
                header={
                  <div className="flex items-center justify-between w-full font-mono text-[11px]">
                    <span className="uppercase tracking-wider">
                      Itens do Plano ({plano.itens.length})
                      {resultado && resultado.total_pecas > 0 ? ` • ${resultado.total_pecas} peças` : ""}
                    </span>
                    {plano.itens.length > 0 && (
                      <button
                        type="button"
                        onClick={limparPlano}
                        className="text-[10px] text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        title="Limpar itens (Ctrl+L)"
                      >
                        LIMPAR TUDO
                      </button>
                    )}
                  </div>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 dark:bg-zinc-900/60 border-b border-slate-200 dark:border-zinc-800 font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                      <tr>
                        <th className="py-2 pl-3 pr-2">Descrição</th>
                        <th className="py-2 px-2">Tecido</th>
                        <th className="py-2 px-2">Medida / Entrada</th>
                        <th className="py-2 px-2 text-center">Encaixe</th>
                        <th className="py-2 px-2 text-right">Imp. (m)</th>
                        <th className="py-2 px-2 text-right">Tecido (m)</th>
                        <th className="py-2 px-2 text-right">Tempo</th>
                        <th className="py-2 pl-1 pr-3 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/60">
                      {plano.itens.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-10 text-center font-mono text-xs text-slate-400 dark:text-zinc-500"
                          >
                            Nenhum item no plano. Use a entrada rápida acima para lançar peças ou metros corridos.
                          </td>
                        </tr>
                      ) : (
                        plano.itens.map((it) => {
                          const calc = resultado?.itens.find((c) => c.id === it.id);
                          const sel = itemSelCalculado?.id === it.id;
                          return (
                            <tr
                              key={it.id}
                              onClick={() => setItemSelId(it.id)}
                              className={`cursor-pointer transition-colors ${
                                calc?.erro
                                  ? "bg-red-50/70 dark:bg-red-950/25"
                                  : sel
                                  ? "bg-blue-50/70 dark:bg-blue-950/30"
                                  : "hover:bg-slate-50 dark:hover:bg-zinc-900/40"
                              }`}
                            >
                              <td className="py-2 pl-3 pr-2 min-w-[140px]">
                                <input
                                  type="text"
                                  value={it.descricao}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => atualizarItem(it.id, { descricao: e.target.value })}
                                  className="w-full bg-transparent font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:bg-white dark:focus:bg-zinc-950 focus:ring-1 focus:ring-blue-500 rounded px-1 -mx-1"
                                />
                                {calc?.erro && (
                                  <div className="text-[10px] font-mono text-red-600 dark:text-red-400 mt-0.5 flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    <span>{calc.erro}</span>
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={it.tecido_id}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => atualizarItem(it.id, { tecido_id: e.target.value })}
                                  className="h-7 px-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono text-[11px] text-slate-800 dark:text-zinc-200"
                                >
                                  {cadastros.tecidos.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.nome}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2 font-mono tabular-nums whitespace-nowrap">
                                {it.modo === "pecas" ? (
                                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="number"
                                      min="1"
                                      value={it.largura_cm}
                                      onChange={(e) =>
                                        atualizarItem(it.id, { largura_cm: parseFloat(e.target.value) || 0 })
                                      }
                                      className="w-12 h-7 px-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-right text-[11px]"
                                      title="Largura (cm)"
                                    />
                                    <span className="text-slate-400">×</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={it.altura_cm}
                                      onChange={(e) =>
                                        atualizarItem(it.id, { altura_cm: parseFloat(e.target.value) || 0 })
                                      }
                                      className="w-12 h-7 px-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-right text-[11px]"
                                      title="Altura (cm)"
                                    />
                                    <span className="text-slate-400">•</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={it.quantidade}
                                      onChange={(e) =>
                                        atualizarItem(it.id, { quantidade: parseInt(e.target.value, 10) || 0 })
                                      }
                                      className="w-12 h-7 px-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-right text-[11px] font-semibold"
                                      title="Quantidade de peças"
                                    />
                                    <span className="text-[10px] text-slate-400">pç</span>
                                    <button
                                      type="button"
                                      onClick={() => atualizarItem(it.id, { nao_girar: !it.nao_girar })}
                                      className={`ml-1 p-1 rounded border cursor-pointer ${
                                        it.nao_girar
                                          ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                                          : "border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                                      }`}
                                      title={it.nao_girar ? "Giro travado (clique para liberar)" : "Giro automático liberado (clique para travar)"}
                                    >
                                      <RotateCw className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0.1"
                                      value={it.metros_corridos}
                                      onChange={(e) =>
                                        atualizarItem(it.id, { metros_corridos: parseFloat(e.target.value) || 0 })
                                      }
                                      className="w-16 h-7 px-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-right text-[11px] font-semibold"
                                    />
                                    <span className="text-[10px] text-slate-400">m corrido</span>
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-[11px] tabular-nums whitespace-nowrap">
                                {calc?.erro ? (
                                  <span className="text-red-500">—</span>
                                ) : it.modo === "metros" ? (
                                  <span className="text-slate-400">direto</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1">
                                    <span>{calc?.pecas_por_linha ?? 0}/lin</span>
                                    {calc?.girado && (
                                      <span className="px-1 py-0.2 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[9px] font-bold">
                                        90°
                                      </span>
                                    )}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                                {calc ? formatNum(calc.metros_impressao) : "—"}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                  {calc ? formatNum(calc.metros_tecido) : "—"}
                                </span>
                                {calc && calc.encolhimento_pct > 0 && (
                                  <span className="block text-[9px] text-slate-400">
                                    +{calc.encolhimento_pct}%
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                                <div>Imp: {calc ? formatMin(calc.tempo_impressao_min) : "—"}</div>
                                <div className="text-[10px] text-slate-400">
                                  Cal: {calc ? formatMin(calc.tempo_calandra_min) : "—"}
                                </div>
                              </td>
                              <td className="py-2 pl-1 pr-3 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removerItem(it.id);
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                  title="Remover item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </SurfaceCard>
            </div>

            {/* Coluna Direita (4 cols): Prévia SVG, Resumo por Tecido, Envio Calandragem */}
            <div className="xl:col-span-4 space-y-4">
              {/* Prévia do Encaixe */}
              <SurfaceCard
                header={
                  <span className="font-mono text-[11px] uppercase tracking-wider">
                    Prévia do Encaixe — {itemSelCalculado?.descricao || "Nenhum item"}
                  </span>
                }
              >
                <EncaixePreviewSvg item={itemSelCalculado} margemCm={plano.margem_cm} />
              </SurfaceCard>

              {/* Resumo por Tecido */}
              <SurfaceCard
                header={
                  <span className="font-mono text-[11px] uppercase tracking-wider">
                    Consumo por Tecido
                  </span>
                }
              >
                <div className="p-3 space-y-2.5">
                  {!resultado || resultado.resumo_por_tecido.length === 0 ? (
                    <div className="text-xs font-mono text-slate-400 dark:text-zinc-500 text-center py-4">
                      Adicione itens para ver o consumo agrupado por tecido.
                    </div>
                  ) : (
                    resultado.resumo_por_tecido.map((r) => {
                      const pct =
                        resultado.total_metros_tecido > 0
                          ? (r.metros_tecido / resultado.total_metros_tecido) * 100
                          : 0;
                      return (
                        <div key={r.tecido_id} className="space-y-1 font-mono text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-800 dark:text-zinc-200">
                              {r.tecido_nome}{" "}
                              <span className="text-[10px] font-normal text-slate-400">
                                ({r.largura_util_cm}cm)
                              </span>
                            </span>
                            <span className="tabular-nums text-slate-900 dark:text-zinc-100 font-bold">
                              {formatNum(r.metros_tecido)} m
                            </span>
                          </div>
                          <div className="h-1.5 rounded bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full bg-blue-600 dark:bg-blue-500"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-zinc-400 tabular-nums">
                            <span>
                              {r.rolos_necessarios} rolo(s) de {r.metros_por_rolo}m
                            </span>
                            <span>Calandra: {formatMin(r.tempo_calandra_min)}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </SurfaceCard>

              {/* Ações: Copiar e Enviar para Calandragem */}
              <SurfaceCard
                header={
                  <span className="font-mono text-[11px] uppercase tracking-wider">
                    Envio para Calandragem
                  </span>
                }
              >
                <div className="p-3 space-y-2.5 font-mono text-xs">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-1 uppercase">
                      Lote (opcional — vazio usa próximo {resultado?.impressora_letra ?? "T"} livre)
                    </label>
                    <input
                      type="text"
                      value={loteManual}
                      onChange={(e) => setLoteManual(e.target.value.toUpperCase())}
                      placeholder={`Automático (${resultado?.impressora_letra ?? "T"}...)`}
                      className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={!resultado || resultado.total_metros_tecido <= 0 || enviando}
                      onClick={enviarParaCalandragem}
                      className="w-full h-9 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      title="Enviar bloco para a fila da Calandragem via Notepad (Ctrl+Shift+Enter)"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{enviando ? "ENVIANDO..." : "ENVIAR PARA CALANDRAGEM"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!resultado || plano.itens.length === 0}
                      onClick={copiarResumo}
                      className="w-full h-8 px-3 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>COPIAR RESUMO DO PLANO</span>
                    </button>
                  </div>
                </div>
              </SurfaceCard>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* ABA 2: CADASTRO DE IMPRESSORAS                                       */}
      {/* ==================================================================== */}
      {aba === "impressoras" && (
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
      )}

      {/* ==================================================================== */}
      {/* ABA 3: CADASTRO DE TECIDOS                                           */}
      {/* ==================================================================== */}
      {aba === "tecidos" && (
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
      )}
    </div>
  );
}
