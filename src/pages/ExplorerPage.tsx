import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  BellRing,
  Camera,
  Check,
  ChevronRight,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  PanelRight,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Scissors,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { PageHeader } from "../components/ui";
import { usePageShortcuts } from "../hooks/useShortcuts";
import { ModuloId } from "../modules/registry";
import {
  CortadorSimulacao,
  ExplorerConfig,
  ExplorerItem,
  ExplorerListagem,
  ExplorerRaiz,
  ExplorerTab,
  IMAGE_EXTS,
  ImagemPreviewInfo,
  NovoArquivoEvento,
  OperacaoResultado,
  SimilaridadeResultado,
  SortDir,
  SortKey,
  ehCortavel,
  extrairTagPlaca,
  formatBytes,
  nomeDaPasta,
  tipoLabel,
  tocarBeepNovoArquivo,
} from "../components/explorer/types";
import { ItemIcon, RaizIcon } from "../components/explorer/ExplorerIcons";
import { ExplorerModals } from "../components/explorer/ExplorerModals";
import { ExplorerTabBar } from "../components/explorer/ExplorerTabBar";
import { SendWhatsappModal } from "../components/explorer/SendWhatsappModal";

let tabSeq = 1;
function novoTabId(): string {
  return `exp-tab-${Date.now().toString(36)}-${tabSeq++}`;
}

export function ExplorerPage({ onNavigate }: { onNavigate?: (id: ModuloId) => void }) {
  const [config, setConfig] = useState<ExplorerConfig>({
    favoritos: [],
    modo_visao: "grade",
    mostrar_ocultos: false,
    mostrar_preview: true,
    ultima_pasta: null,
  });
  const [raizes, setRaizes] = useState<ExplorerRaiz[]>([]);
  const [listagem, setListagem] = useState<ExplorerListagem | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  // Cache de miniaturas e metadados RIP por caminho
  const [thumbMap, setThumbMap] = useState<Record<string, ImagemPreviewInfo>>({});
  const thumbMapRef = useRef<Record<string, ImagemPreviewInfo>>({});
  const geracaoRef = useRef<number>(0);
  const visiblePathsRef = useRef<Set<string>>(new Set());
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    thumbMapRef.current = thumbMap;
  }, [thumbMap]);

  // Histórico de navegação (Voltar / Avançar) + Multi-abas estilo Windows 11
  const [abas, setAbas] = useState<ExplorerTab[]>([]);
  const [abaAtivaId, setAbaAtivaId] = useState<string>("");
  const abasRef = useRef<ExplorerTab[]>([]);
  const abaAtivaIdRef = useRef<string>("");
  useEffect(() => {
    abasRef.current = abas;
  }, [abas]);
  useEffect(() => {
    abaAtivaIdRef.current = abaAtivaId;
  }, [abaAtivaId]);

  const [historico, setHistorico] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);

  // Barra de endereço editável
  const [editandoEndereco, setEditandoEndereco] = useState(false);
  const [enderecoInput, setEnderecoInput] = useState("");
  const enderecoRef = useRef<HTMLInputElement>(null);

  // Busca e ordenação
  const [busca, setBusca] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);
  const [sortKey, setSortKey] = useState<SortKey>("nome");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Seleção e área de transferência
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [ultimoAnchor, setUltimoAnchor] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ caminhos: string[]; mover: boolean } | null>(null);
  const [operando, setOperando] = useState(false);

  // Pré-visualização de imagem / RIP
  const [previewInfo, setPreviewInfo] = useState<ImagemPreviewInfo | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewErro, setPreviewErro] = useState<string | null>(null);
  const [copiadoCaminho, setCopiadoCaminho] = useState(false);

  // Menu de contexto
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; item: ExplorerItem | null } | null>(null);

  // Modais (Nova pasta / Renomear / Confirmar exclusão / Cortar painéis)
  const [modalNovaPasta, setModalNovaPasta] = useState(false);
  const [novaPastaNome, setNovaPastaNome] = useState("");
  const [modalRenomear, setModalRenomear] = useState<ExplorerItem | null>(null);
  const [renomearNome, setRenomearNome] = useState("");
  const [modalExcluir, setModalExcluir] = useState<ExplorerItem[] | null>(null);
  const [modalEnviarZap, setModalEnviarZap] = useState<ExplorerItem | null>(null);

  // Modal de Corte Direto de Painéis no Explorer
  const [modalCortar, setModalCortar] = useState<ExplorerItem[] | null>(null);
  const [cutModo, setCutModo] = useState<"Automático" | "Medidas personalizadas">("Automático");
  const [cutGabarito, setCutGabarito] = useState("");
  const [cutMedida, setCutMedida] = useState("150");
  const [cutMedidasLista, setCutMedidasLista] = useState("140,150,125");
  const [cutSobra, setCutSobra] = useState("0.5");
  const [cutPad, setCutPad] = useState("1.0");
  const [cutTipo, setCutTipo] = useState<"horizontal" | "vertical">("horizontal");
  const [cutCor, setCutCor] = useState("Automática (uma por painel)");
  const [cutInverter, setCutInverter] = useState(false);
  const [cutCidade, setCutCidade] = useState(false);
  const [cutCidadeCor, setCutCidadeCor] = useState("Preto");
  const [cutCidadeLarg, setCutCidadeLarg] = useState("4.0");
  const [cutCidadeAlt, setCutCidadeAlt] = useState("1.0");
  const [cutCidadeMargem, setCutCidadeMargem] = useState("1.0");
  const [cutOverrides, setCutOverrides] = useState<Record<string, string>>({});
  const [cutSimulacao, setCutSimulacao] = useState<CortadorSimulacao | null>(null);
  const [cutSimulando, setCutSimulando] = useState(false);
  const [cutRodando, setCutRodando] = useState(false);
  const [cutProgresso, setCutProgresso] = useState(0);
  const [cutLogs, setCutLogs] = useState<string[]>([]);
  const [cutErro, setCutErro] = useState<string | null>(null);

  // Monitoramento de Pasta e Notificações de novos arquivos salvos
  const [pastaMonitorada, setPastaMonitorada] = useState<string | null>(null);
  const [novoArquivoAlerta, setNovoArquivoAlerta] = useState<NovoArquivoEvento | null>(null);

  // Busca Visual por Imagem (Similaridade / Reverse Search)
  const [modalBuscaImagem, setModalBuscaImagem] = useState(false);
  const [imgReferenciaPreview, setImgReferenciaPreview] = useState<string | null>(null);
  const [buscandoImagem, setBuscandoImagem] = useState(false);
  const [scoresSimilaridade, setScoresSimilaridade] = useState<Record<string, number> | null>(null);

  const mostrarToast = useCallback((tipo: "ok" | "erro", texto: string) => {
    setToast({ tipo, texto });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const salvarConfig = useCallback((proximo: ExplorerConfig) => {
    setConfig(proximo);
    invoke("explorer_save_config", { config: proximo }).catch(() => {});
  }, []);

  const carregarDiretorio = useCallback(
    async (
      caminho: string,
      opts?: { pushHistory?: boolean; mostrarOcultos?: boolean; tabId?: string }
    ) => {
      const pushHistory = opts?.pushHistory ?? true;
      const ocultarFlag = opts?.mostrarOcultos ?? config.mostrar_ocultos;
      const targetTabId = opts?.tabId ?? abaAtivaIdRef.current;
      const ehAbaAtiva = !targetTabId || targetTabId === abaAtivaIdRef.current;

      if (ehAbaAtiva) {
        setCarregando(true);
        setErro(null);
      }
      try {
        const res = await invoke<ExplorerListagem>("explorer_listar_dir", {
          caminho,
          mostrarOcultos: ocultarFlag,
        });

        // Calcula novo histórico da aba alvo
        const abaAlvo = abasRef.current.find((t) => t.id === targetTabId);
        let novoHist = abaAlvo ? abaAlvo.historico : historico;
        let novoIdx = abaAlvo ? abaAlvo.histIdx : histIdx;

        if (pushHistory) {
          const cortado = novoHist.slice(0, novoIdx + 1);
          if (cortado[cortado.length - 1] !== res.caminho) {
            novoHist = [...cortado, res.caminho];
            novoIdx = novoHist.length - 1;
          } else {
            novoHist = cortado;
            novoIdx = cortado.length - 1;
          }
        }

        const titulo = nomeDaPasta(res.caminho);

        if (targetTabId) {
          setAbas((prev) =>
            prev.map((t) =>
              t.id === targetTabId
                ? {
                    ...t,
                    titulo,
                    caminho: res.caminho,
                    listagem: res,
                    historico: novoHist,
                    histIdx: novoIdx,
                    busca: "",
                  }
                : t
            )
          );
        }

        if (!targetTabId || targetTabId === abaAtivaIdRef.current) {
          setListagem(res);
          setHistorico(novoHist);
          setHistIdx(novoIdx);
          setSelecionados([]);
          setUltimoAnchor(null);
          setBusca("");
          setEditandoEndereco(false);
        }

        setConfig((prev) => {
          if (prev.ultima_pasta === res.caminho) return prev;
          const atualizado = { ...prev, ultima_pasta: res.caminho };
          invoke("explorer_save_config", { config: atualizado }).catch(() => {});
          return atualizado;
        });
      } catch (e) {
        if (!targetTabId || targetTabId === abaAtivaIdRef.current) {
          setErro(String(e));
        }
      } finally {
        if (!targetTabId || targetTabId === abaAtivaIdRef.current) {
          setCarregando(false);
        }
      }
    },
    [config.mostrar_ocultos, historico, histIdx]
  );

  const selecionarAba = useCallback(
    (id: string) => {
      if (id === abaAtivaIdRef.current) return;
      // Salva busca atual da aba que está saindo
      const saindoId = abaAtivaIdRef.current;
      if (saindoId) {
        setAbas((prev) => prev.map((t) => (t.id === saindoId ? { ...t, busca } : t)));
      }
      const destino = abasRef.current.find((t) => t.id === id);
      if (!destino) return;

      abaAtivaIdRef.current = id;
      setAbaAtivaId(id);
      setErro(null);
      setEditandoEndereco(false);
      setSelecionados([]);
      setUltimoAnchor(null);
      setScoresSimilaridade(null);
      setHistorico(destino.historico);
      setHistIdx(destino.histIdx);
      setBusca(destino.busca);

      if (destino.listagem) {
        setListagem(destino.listagem);
      } else if (destino.caminho) {
        carregarDiretorio(destino.caminho, { pushHistory: false, tabId: id });
      }
    },
    [busca, carregarDiretorio]
  );

  const abrirEmNovaAba = useCallback(
    (caminhoAlvo?: string) => {
      const alvo =
        caminhoAlvo ??
        listagem?.caminho ??
        raizes.find((r) => r.existe)?.caminho;
      if (!alvo) return;

      // Salva busca da aba atual antes de trocar
      const atualId = abaAtivaIdRef.current;
      const novaId = novoTabId();
      const novaAba: ExplorerTab = {
        id: novaId,
        titulo: nomeDaPasta(alvo),
        caminho: alvo,
        historico: [alvo],
        histIdx: 0,
        busca: "",
        listagem: null,
      };

      setAbas((prev) => [
        ...prev.map((t) => (t.id === atualId ? { ...t, busca } : t)),
        novaAba,
      ]);
      abaAtivaIdRef.current = novaId;
      setAbaAtivaId(novaId);
      setSelecionados([]);
      setUltimoAnchor(null);
      setScoresSimilaridade(null);
      setBusca("");
      setHistorico([alvo]);
      setHistIdx(0);

      carregarDiretorio(alvo, { pushHistory: false, tabId: novaId });
    },
    [listagem, raizes, busca, carregarDiretorio]
  );

  const fecharAba = useCallback(
    (id: string) => {
      const lista = abasRef.current;
      if (lista.length <= 1) return;
      const idx = lista.findIndex((t) => t.id === id);
      if (idx < 0) return;

      const restantes = lista.filter((t) => t.id !== id);
      setAbas(restantes);

      if (id === abaAtivaIdRef.current) {
        const proxima = restantes[Math.max(0, idx - 1)] ?? restantes[0];
        if (proxima) {
          abaAtivaIdRef.current = proxima.id;
          setAbaAtivaId(proxima.id);
          setErro(null);
          setEditandoEndereco(false);
          setSelecionados([]);
          setUltimoAnchor(null);
          setScoresSimilaridade(null);
          setHistorico(proxima.historico);
          setHistIdx(proxima.histIdx);
          setBusca(proxima.busca);
          if (proxima.listagem) {
            setListagem(proxima.listagem);
          } else if (proxima.caminho) {
            carregarDiretorio(proxima.caminho, { pushHistory: false, tabId: proxima.id });
          }
        }
      }
    },
    [carregarDiretorio]
  );

  // Inicialização: carrega config + raízes + abre pasta inicial válida
  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const [cfg, rzs] = await Promise.all([
          invoke<ExplorerConfig>("explorer_get_config"),
          invoke<ExplorerRaiz[]>("explorer_listar_raizes"),
        ]);
        if (!ativo) return;
        const cfgNorm: ExplorerConfig = {
          favoritos: cfg.favoritos ?? [],
          modo_visao: cfg.modo_visao === "lista" ? "lista" : "grade",
          mostrar_ocultos: !!cfg.mostrar_ocultos,
          mostrar_preview: cfg.mostrar_preview ?? true,
          ultima_pasta: cfg.ultima_pasta ?? null,
        };
        setConfig(cfgNorm);
        setRaizes(rzs);

        // Escolhe primeira pasta existente: ultima_pasta -> Pasta do Dia -> Base -> Home -> 1ª raiz existente
        const candidatos: string[] = [];
        if (cfgNorm.ultima_pasta) candidatos.push(cfgNorm.ultima_pasta);
        for (const r of rzs) {
          if (r.existe) candidatos.push(r.caminho);
        }

        for (const c of candidatos) {
          try {
            const res = await invoke<ExplorerListagem>("explorer_listar_dir", {
              caminho: c,
              mostrarOcultos: cfgNorm.mostrar_ocultos,
            });
            if (!ativo) return;
            const idInicial = novoTabId();
            const tabInicial: ExplorerTab = {
              id: idInicial,
              titulo: nomeDaPasta(res.caminho),
              caminho: res.caminho,
              historico: [res.caminho],
              histIdx: 0,
              busca: "",
              listagem: res,
            };
            abaAtivaIdRef.current = idInicial;
            setAbaAtivaId(idInicial);
            setAbas([tabInicial]);
            setListagem(res);
            setHistorico([res.caminho]);
            setHistIdx(0);
            return;
          } catch {
            // tenta próximo candidato
          }
        }
        if (ativo) setErro("Nenhum diretório inicial acessível.");
      } catch (e) {
        if (ativo) setErro(String(e));
      }
    })();
    return () => {
      ativo = false;
    };
  }, []);

  // Monitoramento: verifica no backend se já há uma pasta monitorada
  useEffect(() => {
    invoke<string | null>("explorer_pasta_monitorada")
      .then((p) => {
        if (p) setPastaMonitorada(p);
      })
      .catch(() => {});
  }, []);

  // Monitoramento: escuta evento reativo quando novo arquivo é salvo na pasta vigiada
  useEffect(() => {
    const unlistenPromise = listen<NovoArquivoEvento>("explorer://novo-arquivo", (event) => {
      const payload = event.payload;
      tocarBeepNovoArquivo();
      setNovoArquivoAlerta(payload);
      mostrarToast("ok", `🔔 Novo arquivo detectado: ${payload.nome}`);

      // Se a pasta aberta for a mesma do arquivo salvo, recarrega a listagem em background
      if (listagem && listagem.caminho.toLowerCase() === payload.pasta.toLowerCase()) {
        carregarDiretorio(listagem.caminho, { pushHistory: false });
      }
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [listagem, carregarDiretorio, mostrarToast]);

  const alternarMonitoramento = useCallback(async () => {
    if (!listagem) return;
    if (pastaMonitorada) {
      try {
        await invoke("explorer_parar_monitoramento");
        setPastaMonitorada(null);
        mostrarToast("ok", "Monitoramento de pasta desativado.");
      } catch (e) {
        mostrarToast("erro", String(e));
      }
    } else {
      try {
        await invoke("explorer_iniciar_monitoramento", { pasta: listagem.caminho });
        setPastaMonitorada(listagem.caminho);
        mostrarToast("ok", `Monitorando novos arquivos em: ${nomeDaPasta(listagem.caminho)}`);
      } catch (e) {
        mostrarToast("erro", String(e));
      }
    }
  }, [listagem, pastaMonitorada, mostrarToast]);

  // Busca por imagem: executa busca de similaridade visual contra arquivos de imagem da pasta atual
  const executarBuscaPorImagem = useCallback(async (ref: string) => {
    if (!listagem) return;
    const imagensDaPasta = listagem.itens
      .filter((it) => !it.eh_pasta && IMAGE_EXTS.has(it.extensao))
      .map((it) => it.caminho);

    if (imagensDaPasta.length === 0) {
      mostrarToast("erro", "Esta pasta não contém arquivos de imagem para comparar.");
      return;
    }

    setBuscandoImagem(true);
    try {
      const resultados = await invoke<SimilaridadeResultado[]>("explorer_buscar_por_imagem", {
        referencia: ref,
        caminhos: imagensDaPasta,
      });

      const map: Record<string, number> = {};
      for (const r of resultados) {
        map[r.caminho] = r.score;
      }
      setScoresSimilaridade(map);
      setModalBuscaImagem(false);
      mostrarToast("ok", `Busca visual concluída: ${resultados.length} imagens comparadas.`);
    } catch (e) {
      mostrarToast("erro", `Erro na busca por imagem: ${e}`);
    } finally {
      setBuscandoImagem(false);
    }
  }, [listagem, mostrarToast]);

  const limparBuscaImagem = useCallback(() => {
    setScoresSimilaridade(null);
    setImgReferenciaPreview(null);
  }, []);

  // Interceptador global de Ctrl+V de imagem para busca reversa
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (loadEvent) => {
              const dataUrl = loadEvent.target?.result as string;
              if (dataUrl) {
                setImgReferenciaPreview(dataUrl);
                setModalBuscaImagem(true);
              }
            };
            reader.readAsDataURL(file);
            break;
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  // Lista filtrada e ordenada (pastas sempre primeiro, estilo Windows Explorer)
  const itensVisiveis = useMemo(() => {
    if (!listagem) return [];
    const q = busca.trim().toLowerCase();
    const filtrados = q
      ? listagem.itens.filter(
          (i) => i.nome.toLowerCase().includes(q) || i.extensao.toLowerCase().includes(q)
        )
      : [...listagem.itens];

    // Se busca visual estiver ativa, ordena por similaridade visual!
    if (scoresSimilaridade) {
      filtrados.sort((a, b) => {
        if (a.eh_pasta !== b.eh_pasta) return a.eh_pasta ? 1 : -1;
        const sa = scoresSimilaridade[a.caminho] ?? -1;
        const sb = scoresSimilaridade[b.caminho] ?? -1;
        return sb - sa;
      });
      return filtrados;
    }

    const mult = sortDir === "asc" ? 1 : -1;
    filtrados.sort((a, b) => {
      if (a.eh_pasta !== b.eh_pasta) return a.eh_pasta ? -1 : 1;
      switch (sortKey) {
        case "nome":
          return a.nome.localeCompare(b.nome, "pt-BR", { numeric: true, sensitivity: "base" }) * mult;
        case "modificado":
          return (a.modificado_ms - b.modificado_ms) * mult;
        case "tipo":
          return tipoLabel(a).localeCompare(tipoLabel(b), "pt-BR") * mult || a.nome.localeCompare(b.nome, "pt-BR");
        case "tamanho":
          return (a.tamanho_bytes - b.tamanho_bytes) * mult;
      }
    });
    return filtrados;
  }, [listagem, busca, sortKey, sortDir, scoresSimilaridade]);

  const itensSelecionadosObj = useMemo(() => {
    const set = new Set(selecionados);
    return itensVisiveis.filter((i) => set.has(i.caminho));
  }, [itensVisiveis, selecionados]);

  const paineisSelecionados = useMemo(
    () => itensSelecionadosObj.filter(ehCortavel),
    [itensSelecionadosObj]
  );

  const itemUnico = itensSelecionadosObj.length === 1 ? itensSelecionadosObj[0] : null;

  // Observador de viewport (IntersectionObserver) para priorizar miniaturas visíveis na tela
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root) return;

    visiblePathsRef.current.clear();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const path = (entry.target as HTMLElement).dataset.thumbPath;
          if (!path) continue;
          if (entry.isIntersecting) {
            visiblePathsRef.current.add(path);
          } else {
            visiblePathsRef.current.delete(path);
          }
        }
      },
      { root, rootMargin: "350px 0px" }
    );

    const nodes = root.querySelectorAll<HTMLElement>("[data-thumb-path]");
    nodes.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
  }, [itensVisiveis, config.modo_visao]);

  // Carregamento turbo em 2 fases:
  // Fase 1: 1 chamada batch (explorer_carregar_cache_lote) busca todo o cache RAM + SSD local em <15ms (ZERO I/O na rede)
  // Fase 2: 4 workers concorrentes priorizando itens visíveis no viewport + cancelamento por geração ao trocar de pasta
  useEffect(() => {
    const imagensDaPasta = itensVisiveis.filter(
      (it) => !it.eh_pasta && IMAGE_EXTS.has(it.extensao) && !thumbMapRef.current[it.caminho]
    );
    if (imagensDaPasta.length === 0) return;

    let cancelado = false;
    const geracao = ++geracaoRef.current;
    invoke("explorer_set_geracao", { geracao }).catch(() => {});

    let pendingBatch: Record<string, ImagemPreviewInfo> = {};
    let batchTimer: number | null = null;

    const flushBatch = () => {
      if (Object.keys(pendingBatch).length === 0) return;
      const snapshot = { ...pendingBatch };
      pendingBatch = {};
      setThumbMap((prev) => {
        let atual = { ...prev, ...snapshot };
        // Poda preventiva: se o cache de miniaturas na RAM do WebView ultrapassar 450 itens, poda os mais antigos
        const chaves = Object.keys(atual);
        if (chaves.length > 450) {
          const podado: Record<string, ImagemPreviewInfo> = {};
          const manter = chaves.slice(chaves.length - 280);
          for (const k of manter) {
            podado[k] = atual[k];
          }
          atual = podado;
        }
        return atual;
      });
    };

    const iniciar = async () => {
      // Fase 1: Batch cache lookup instantâneo (RAM + SSD local em paralelo no Rust)
      let faltantes = imagensDaPasta;
      try {
        const emCache = await invoke<Record<string, ImagemPreviewInfo>>("explorer_carregar_cache_lote", {
          itens: imagensDaPasta.map((it) => ({
            caminho: it.caminho,
            tamanho_bytes: it.tamanho_bytes,
            modificado_ms: it.modificado_ms,
          })),
        });
        if (cancelado) return;
        const chavesCache = Object.keys(emCache);
        if (chavesCache.length > 0) {
          for (const k of chavesCache) {
            thumbMapRef.current[k] = emCache[k];
          }
          setThumbMap((prev) => ({ ...prev, ...emCache }));
          faltantes = imagensDaPasta.filter((it) => !emCache[it.caminho]);
        }
      } catch {
        // segue para fase 2 normalmente
      }

      if (cancelado || faltantes.length === 0) return;

      // Fase 2: Fila dinâmica priorizando itens visíveis no viewport
      const fila = [...faltantes];
      const CONCORRENCIA = 4;

      const pegarProximo = (): ExplorerItem | undefined => {
        if (fila.length === 0) return undefined;
        // Prioridade máxima: primeiro item da fila que está visível na tela agora
        const visIdx = fila.findIndex((it) => visiblePathsRef.current.has(it.caminho));
        if (visIdx >= 0) {
          return fila.splice(visIdx, 1)[0];
        }
        // Fallback: próximo da ordem natural (pré-carregamento abaixo da dobra)
        return fila.shift();
      };

      const worker = async () => {
        while (!cancelado) {
          const alvo = pegarProximo();
          if (!alvo) break;
          if (thumbMapRef.current[alvo.caminho]) continue;
          try {
            const info = await invoke<ImagemPreviewInfo>("explorer_inspecionar_imagem", {
              caminho: alvo.caminho,
              geracao,
              tamanhoBytes: alvo.tamanho_bytes,
              modificadoMs: alvo.modificado_ms,
            });
            if (cancelado) break;
            thumbMapRef.current[alvo.caminho] = info;
            pendingBatch[alvo.caminho] = info;

            if (Object.keys(pendingBatch).length >= 3) {
              if (batchTimer) {
                window.clearTimeout(batchTimer);
                batchTimer = null;
              }
              flushBatch();
            } else if (!batchTimer) {
              batchTimer = window.setTimeout(() => {
                batchTimer = null;
                flushBatch();
              }, 60);
            }
          } catch {
            // ignora arquivo corrompido, inacessível ou cancelado por troca de pasta
          }
        }
        flushBatch();
      };

      const workers = Array.from(
        { length: Math.min(CONCORRENCIA, fila.length) },
        () => worker()
      );
      await Promise.all(workers);
    };

    iniciar().catch(() => {});

    return () => {
      cancelado = true;
      if (batchTimer) {
        window.clearTimeout(batchTimer);
        batchTimer = null;
      }
      flushBatch();
    };
  }, [itensVisiveis]);

  // Carrega pré-visualização e telemetria RIP quando 1 imagem está selecionada
  useEffect(() => {
    if (!config.mostrar_preview || !itemUnico || itemUnico.eh_pasta || !IMAGE_EXTS.has(itemUnico.extensao)) {
      setPreviewInfo(null);
      setPreviewErro(null);
      setPreviewLoading(false);
      return;
    }

    const cached = thumbMap[itemUnico.caminho];
    if (cached) {
      setPreviewInfo(cached);
      setPreviewErro(null);
      setPreviewLoading(false);
      return;
    }

    let cancelado = false;
    setPreviewLoading(true);
    setPreviewErro(null);
    setPreviewInfo(null);

    invoke<ImagemPreviewInfo>("explorer_inspecionar_imagem", { caminho: itemUnico.caminho })
      .then((info) => {
        if (!cancelado) {
          setPreviewInfo(info);
          setThumbMap((prev) => ({ ...prev, [itemUnico.caminho]: info }));
        }
      })
      .catch((e) => {
        if (!cancelado) setPreviewErro(String(e));
      })
      .finally(() => {
        if (!cancelado) setPreviewLoading(false);
      });

    return () => {
      cancelado = true;
    };
  }, [config.mostrar_preview, itemUnico, thumbMap]);

  // Fecha menu de contexto ao clicar fora
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
    };
  }, [ctxMenu]);

  // Navegação
  const podeVoltar = histIdx > 0;
  const podeAvancar = histIdx >= 0 && histIdx < historico.length - 1;

  const irVoltar = useCallback(() => {
    if (!podeVoltar) return;
    const novoIdx = histIdx - 1;
    const idAtiva = abaAtivaIdRef.current;
    setHistIdx(novoIdx);
    if (idAtiva) {
      setAbas((prev) => prev.map((t) => (t.id === idAtiva ? { ...t, histIdx: novoIdx } : t)));
    }
    carregarDiretorio(historico[novoIdx], { pushHistory: false });
  }, [podeVoltar, histIdx, historico, carregarDiretorio]);

  const irAvancar = useCallback(() => {
    if (!podeAvancar) return;
    const novoIdx = histIdx + 1;
    const idAtiva = abaAtivaIdRef.current;
    setHistIdx(novoIdx);
    if (idAtiva) {
      setAbas((prev) => prev.map((t) => (t.id === idAtiva ? { ...t, histIdx: novoIdx } : t)));
    }
    carregarDiretorio(historico[novoIdx], { pushHistory: false });
  }, [podeAvancar, histIdx, historico, carregarDiretorio]);

  const irAcima = useCallback(() => {
    if (listagem?.pai) {
      carregarDiretorio(listagem.pai);
    }
  }, [listagem, carregarDiretorio]);

  const atualizar = useCallback(() => {
    if (listagem?.caminho) {
      carregarDiretorio(listagem.caminho, { pushHistory: false });
    }
    invoke<ExplorerRaiz[]>("explorer_listar_raizes").then(setRaizes).catch(() => {});
  }, [listagem, carregarDiretorio]);

  // Ouvintes do Cortador para execução de corte direto no Explorer
  useEffect(() => {
    const unSt = listen<boolean>("cortador-status", (e) => setCutRodando(e.payload));
    const unProg = listen<{ current: number; total: number }>("cortador-progress", (e) => {
      setCutProgresso(e.payload.total > 0 ? (e.payload.current / e.payload.total) * 100 : 0);
    });
    const unLog = listen<string>("cortador-log", (e) => {
      setCutLogs((prev) => [...prev.slice(-300), e.payload]);
    });
    const unDone = listen<{ ok: number; err: number; cancelled: boolean }>("cortador-done", (e) => {
      if (e.payload.ok > 0) {
        mostrarToast("ok", `Corte finalizado: ${e.payload.ok} painel(is) fatiado(s) com sucesso!`);
        atualizar();
      } else if (e.payload.err > 0) {
        mostrarToast("erro", `Corte concluído com ${e.payload.err} erro(s).`);
      }
    });
    return () => {
      unSt.then((fn) => fn());
      unProg.then((fn) => fn());
      unLog.then((fn) => fn());
      unDone.then((fn) => fn());
    };
  }, [atualizar, mostrarToast]);

  const abrirModalCorte = useCallback(
    async (alvos?: ExplorerItem[]) => {
      const lista = (alvos ?? paineisSelecionados).filter(ehCortavel);
      if (lista.length === 0) {
        mostrarToast("erro", "Selecione ao menos um painel (imagem ainda não cortada) para fatiar.");
        return;
      }
      setCutErro(null);
      setCutLogs([]);
      setCutProgresso(0);
      setModalCortar(lista);

      try {
        const cfg = await invoke<Record<string, any>>("cortador_get_config");
        if (cfg.modo === "Medidas personalizadas" || cfg.modo === "Automático") {
          setCutModo(cfg.modo);
        }
        const a = cfg.auto || {};
        setCutGabarito(a.gabarito || cfg.medidas?.gabarito || "");
        setCutMedida(String(a.medida ?? 150));
        setCutSobra(String(a.sobreposicao ?? 0.5));
        setCutPad(String(a.pad ?? 1.0));
        setCutTipo(a.tipo === "vertical" ? "vertical" : "horizontal");
        setCutCor(a.cor || "Automática (uma por painel)");
        setCutInverter(Boolean(a.inverter));
        setCutCidade(Boolean(a.cidade));
        setCutCidadeCor(a.cidade_cor || "Preto");
        setCutCidadeLarg(String(a.cidade_largura ?? 4.0));
        setCutCidadeAlt(String(a.cidade_altura ?? 1.0));
        setCutCidadeMargem(String(a.cidade_margem ?? 1.0));
        setCutOverrides(a.overrides || {});
        const m = cfg.medidas || {};
        if (m.medidas) {
          setCutMedidasLista(Array.isArray(m.medidas) ? m.medidas.join(",") : String(m.medidas));
        }
      } catch {
        // usa padrões
      }
    },
    [paineisSelecionados, mostrarToast]
  );

  // Simula automaticamente sempre que abrir o modal ou alterar parâmetros de corte
  useEffect(() => {
    if (!modalCortar || modalCortar.length === 0) {
      setCutSimulacao(null);
      return;
    }
    let cancelado = false;
    setCutSimulando(true);
    const pastaAtual = listagem?.caminho || "";
    const arquivos = modalCortar.map((i) => i.caminho);

    const runSim = async () => {
      try {
        if (cutModo === "Automático") {
          const res = await invoke<CortadorSimulacao>("cortador_simular_auto", {
            payload: {
              pasta: pastaAtual,
              arquivos,
              gabarito: cutGabarito,
              saida: "",
              medida: Math.max(1, Number(cutMedida.replace(",", ".")) || 150),
              sobreposicao: Math.max(0, Number(cutSobra.replace(",", ".")) || 0.5),
              pad: Math.max(0, Number(cutPad.replace(",", ".")) || 1.0),
              tipo: cutTipo,
              workers: 4,
              cor: cutCor,
              inverter: cutInverter,
              mover: false,
              cidade: cutCidade,
              cidade_cor: cutCidadeCor,
              cidade_largura: Number(cutCidadeLarg.replace(",", ".")) || 4.0,
              cidade_altura: Number(cutCidadeAlt.replace(",", ".")) || 1.0,
              cidade_margem: Number(cutCidadeMargem.replace(",", ".")) || 1.0,
              overrides: cutOverrides,
            },
          });
          if (!cancelado) setCutSimulacao(res);
        } else {
          const lista = cutMedidasLista
            .split(",")
            .map((s) => Number(s.trim().replace(",", ".")))
            .filter((n) => !Number.isNaN(n) && n > 0);
          if (lista.length === 0) {
            if (!cancelado) setCutSimulacao(null);
            return;
          }
          const res = await invoke<CortadorSimulacao>("cortador_simular_medidas", {
            payload: {
              entrada: pastaAtual,
              arquivos,
              saida: "",
              gabarito: cutGabarito,
              medidas: lista,
              sobreposicao: Math.max(0, Number(cutSobra.replace(",", ".")) || 0.5),
              pad: Math.max(0, Number(cutPad.replace(",", ".")) || 1.0),
              tipo: cutTipo,
              cor: cutCor.startsWith("Automática") ? "Preto" : cutCor,
              inverter: cutInverter,
              mover: false,
            },
          });
          if (!cancelado) setCutSimulacao(res);
        }
      } catch (e) {
        if (!cancelado) setCutErro(String(e));
      } finally {
        if (!cancelado) setCutSimulando(false);
      }
    };
    runSim();
    return () => {
      cancelado = true;
    };
  }, [
    modalCortar,
    listagem?.caminho,
    cutModo,
    cutGabarito,
    cutMedida,
    cutMedidasLista,
    cutSobra,
    cutPad,
    cutTipo,
    cutCor,
    cutInverter,
    cutCidade,
    cutCidadeCor,
    cutCidadeLarg,
    cutCidadeAlt,
    cutCidadeMargem,
    cutOverrides,
  ]);

  const selecionarGabaritoCorte = async () => {
    const f = await open({
      multiple: false,
      defaultPath: cutGabarito || listagem?.caminho || undefined,
      filters: [{ name: "Imagens", extensions: ["png", "tif", "tiff", "jpg", "jpeg"] }],
    });
    if (typeof f === "string") setCutGabarito(f);
  };

  const executarCorteDireto = async () => {
    if (!modalCortar || modalCortar.length === 0 || cutRodando) return;
    if (!cutGabarito.trim()) {
      setCutErro("Selecione o arquivo de Gabarito antes de cortar.");
      return;
    }
    setCutErro(null);
    setCutLogs([]);
    setCutProgresso(0);

    const pastaAtual = listagem?.caminho || "";
    const arquivos = modalCortar.map((i) => i.caminho);

    try {
      if (cutModo === "Automático") {
        const autoPayload = {
          pasta: pastaAtual,
          arquivos,
          gabarito: cutGabarito.trim(),
          saida: "",
          medida: Math.max(1, Number(cutMedida.replace(",", ".")) || 150),
          sobreposicao: Math.max(0, Number(cutSobra.replace(",", ".")) || 0.5),
          pad: Math.max(0, Number(cutPad.replace(",", ".")) || 1.0),
          tipo: cutTipo,
          workers: 4,
          cor: cutCor,
          inverter: cutInverter,
          mover: false,
          cidade: cutCidade,
          cidade_cor: cutCidadeCor,
          cidade_largura: Number(cutCidadeLarg.replace(",", ".")) || 4.0,
          cidade_altura: Number(cutCidadeAlt.replace(",", ".")) || 1.0,
          cidade_margem: Number(cutCidadeMargem.replace(",", ".")) || 1.0,
          overrides: cutOverrides,
        };
        await invoke("cortador_executar_auto", { payload: autoPayload });
      } else {
        const lista = cutMedidasLista
          .split(",")
          .map((s) => Number(s.trim().replace(",", ".")))
          .filter((n) => !Number.isNaN(n) && n > 0);
        if (lista.length === 0) {
          setCutErro("Informe ao menos uma medida válida separada por vírgula (ex: 140,150,125).");
          return;
        }
        await invoke("cortador_executar_medidas", {
          payload: {
            entrada: pastaAtual,
            arquivos,
            saida: "",
            gabarito: cutGabarito.trim(),
            medidas: lista,
            sobreposicao: Math.max(0, Number(cutSobra.replace(",", ".")) || 0.5),
            pad: Math.max(0, Number(cutPad.replace(",", ".")) || 1.0),
            tipo: cutTipo,
            cor: cutCor.startsWith("Automática") ? "Preto" : cutCor,
            inverter: cutInverter,
            mover: false,
          },
        });
      }
    } catch (e) {
      setCutErro(String(e));
    }
  };

  const abrirNaAbaCortador = (alvos?: ExplorerItem[]) => {
    const lista = (alvos ?? modalCortar ?? paineisSelecionados).filter(ehCortavel);
    if (lista.length === 0) return;
    sessionStorage.setItem(
      "pcp-cortador-preselecionados",
      JSON.stringify({
        arquivos: lista.map((i) => i.caminho),
        pasta: listagem?.caminho || "",
      })
    );
    setModalCortar(null);
    onNavigate?.("cortador");
  };

  const abrirItem = useCallback(
    async (item: ExplorerItem) => {
      if (item.eh_pasta) {
        carregarDiretorio(item.caminho);
      } else {
        try {
          await openPath(item.caminho);
        } catch (e) {
          mostrarToast("erro", `Erro ao abrir arquivo: ${e}`);
        }
      }
    },
    [carregarDiretorio, mostrarToast]
  );

  const revelarNoSistema = useCallback(
    async (caminho: string) => {
      try {
        await invoke("explorer_revelar_no_sistema", { caminho });
      } catch (e) {
        mostrarToast("erro", String(e));
      }
    },
    [mostrarToast]
  );

  const copiarCaminho = useCallback(
    async (caminho: string) => {
      try {
        await navigator.clipboard.writeText(caminho);
        setCopiadoCaminho(true);
        mostrarToast("ok", "Caminho copiado para a área de transferência");
        window.setTimeout(() => setCopiadoCaminho(false), 1800);
      } catch {
        mostrarToast("erro", "Não foi possível copiar o caminho");
      }
    },
    [mostrarToast]
  );

  // Operações de arquivo
  const acaoCopiar = useCallback(
    (mover: boolean, alvoEspecifico?: ExplorerItem[]) => {
      const lista = alvoEspecifico ?? itensSelecionadosObj;
      if (lista.length === 0) return;
      setClipboard({ caminhos: lista.map((i) => i.caminho), mover });
      mostrarToast(
        "ok",
        `${lista.length} item(ns) ${mover ? "recortado(s)" : "copiado(s)"} — pressione Ctrl+V para colar`
      );
    },
    [itensSelecionadosObj, mostrarToast]
  );

  const acaoColar = useCallback(async () => {
    if (!clipboard || !listagem?.caminho || operando) return;
    setOperando(true);
    try {
      const res = await invoke<OperacaoResultado>("explorer_copiar_ou_mover", {
        origens: clipboard.caminhos,
        destinoDir: listagem.caminho,
        mover: clipboard.mover,
      });
      if (clipboard.mover) setClipboard(null);
      if (res.falhas.length > 0) {
        mostrarToast("erro", `${res.ok} concluído(s), ${res.falhas.length} falha(s): ${res.falhas[0]}`);
      } else {
        mostrarToast(
          "ok",
          `${res.ok} item(ns) ${clipboard.mover ? "movido(s)" : "colado(s)"} com sucesso`
        );
      }
      await carregarDiretorio(listagem.caminho, { pushHistory: false });
    } catch (e) {
      mostrarToast("erro", String(e));
    } finally {
      setOperando(false);
    }
  }, [clipboard, listagem, operando, carregarDiretorio, mostrarToast]);

  const confirmarNovaPasta = useCallback(async () => {
    if (!listagem?.caminho || !novaPastaNome.trim()) return;
    setOperando(true);
    try {
      const criado = await invoke<string>("explorer_criar_pasta", {
        pai: listagem.caminho,
        nome: novaPastaNome.trim(),
      });
      setModalNovaPasta(false);
      setNovaPastaNome("");
      await carregarDiretorio(listagem.caminho, { pushHistory: false });
      setSelecionados([criado]);
      mostrarToast("ok", "Pasta criada com sucesso");
    } catch (e) {
      mostrarToast("erro", String(e));
    } finally {
      setOperando(false);
    }
  }, [listagem, novaPastaNome, carregarDiretorio, mostrarToast]);

  const confirmarRenomear = useCallback(async () => {
    if (!modalRenomear || !listagem?.caminho || !renomearNome.trim()) return;
    setOperando(true);
    try {
      const novoCaminho = await invoke<string>("explorer_renomear", {
        caminho: modalRenomear.caminho,
        novoNome: renomearNome.trim(),
      });
      setModalRenomear(null);
      setRenomearNome("");
      await carregarDiretorio(listagem.caminho, { pushHistory: false });
      setSelecionados([novoCaminho]);
      mostrarToast("ok", "Item renomeado");
    } catch (e) {
      mostrarToast("erro", String(e));
    } finally {
      setOperando(false);
    }
  }, [modalRenomear, listagem, renomearNome, carregarDiretorio, mostrarToast]);

  const confirmarExcluir = useCallback(async () => {
    if (!modalExcluir || !listagem?.caminho) return;
    setOperando(true);
    try {
      const res = await invoke<OperacaoResultado>("explorer_excluir", {
        caminhos: modalExcluir.map((i) => i.caminho),
      });
      setModalExcluir(null);
      if (res.falhas.length > 0) {
        mostrarToast("erro", `${res.ok} excluído(s), ${res.falhas.length} falha(s): ${res.falhas[0]}`);
      } else {
        mostrarToast("ok", `${res.ok} item(ns) excluído(s)`);
      }
      await carregarDiretorio(listagem.caminho, { pushHistory: false });
    } catch (e) {
      mostrarToast("erro", String(e));
    } finally {
      setOperando(false);
    }
  }, [modalExcluir, listagem, carregarDiretorio, mostrarToast]);

  const toggleFavorito = useCallback(
    (caminho: string) => {
      const jaTem = config.favoritos.includes(caminho);
      const favoritos = jaTem
        ? config.favoritos.filter((f) => f !== caminho)
        : [...config.favoritos, caminho];
      salvarConfig({ ...config, favoritos });
      mostrarToast("ok", jaTem ? "Removido do Acesso Rápido" : "Fixado no Acesso Rápido");
    },
    [config, salvarConfig, mostrarToast]
  );

  const toggleOcultos = useCallback(() => {
    const proximo = !config.mostrar_ocultos;
    salvarConfig({ ...config, mostrar_ocultos: proximo });
    if (listagem?.caminho) {
      carregarDiretorio(listagem.caminho, { pushHistory: false, mostrarOcultos: proximo });
    }
  }, [config, salvarConfig, listagem, carregarDiretorio]);

  const togglePreview = useCallback(() => {
    salvarConfig({ ...config, mostrar_preview: !config.mostrar_preview });
  }, [config, salvarConfig]);

  const setModoVisao = useCallback(
    (modo: "lista" | "grade") => {
      salvarConfig({ ...config, modo_visao: modo });
    },
    [config, salvarConfig]
  );

  const alternarOrdem = (col: SortKey) => {
    if (sortKey === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(col);
      setSortDir("asc");
    }
  };

  // Seleção estilo Windows Explorer (Clique / Ctrl+Clique / Shift+Clique)
  const selecionarItem = (item: ExplorerItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.shiftKey && ultimoAnchor) {
      const idxA = itensVisiveis.findIndex((x) => x.caminho === ultimoAnchor);
      const idxB = itensVisiveis.findIndex((x) => x.caminho === item.caminho);
      if (idxA >= 0 && idxB >= 0) {
        const [ini, fim] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
        setSelecionados(itensVisiveis.slice(ini, fim + 1).map((x) => x.caminho));
        return;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      setSelecionados((prev) =>
        prev.includes(item.caminho) ? prev.filter((c) => c !== item.caminho) : [...prev, item.caminho]
      );
      setUltimoAnchor(item.caminho);
      return;
    }
    setSelecionados([item.caminho]);
    setUltimoAnchor(item.caminho);
  };

  // Atalhos de teclado da tela via usePageShortcuts
  usePageShortcuts([
    {
      id: "exp-newtab",
      combo: "ctrl+t",
      keys: "Ctrl+T",
      label: "Abrir nova aba na pasta atual",
      action: () => abrirEmNovaAba(),
    },
    {
      id: "exp-closetab",
      combo: "ctrl+w",
      keys: "Ctrl+W",
      label: "Fechar aba atual do Explorer",
      action: () => {
        if (abaAtivaIdRef.current) fecharAba(abaAtivaIdRef.current);
      },
    },
    ...Array.from({ length: Math.min(9, abas.length) }, (_, idx) => ({
      id: `exp-tab-${idx + 1}`,
      combo: `alt+${idx + 1}`,
      keys: `Alt+${idx + 1}`,
      label: `Ir para aba ${idx + 1} (${abas[idx]?.titulo ?? ""})`,
      action: () => {
        const t = abas[idx];
        if (t) selecionarAba(t.id);
      },
    })),
    {
      id: "exp-refresh",
      combo: "ctrl+r",
      keys: "Ctrl+R",
      label: "Atualizar pasta atual",
      action: atualizar,
    },
    {
      id: "exp-search",
      combo: "ctrl+f",
      keys: "Ctrl+F",
      label: "Filtrar itens na pasta atual",
      action: () => {
        buscaRef.current?.focus();
        buscaRef.current?.select();
      },
    },
    {
      id: "exp-address",
      combo: "alt+d",
      keys: "Alt+D",
      label: "Editar barra de endereço",
      action: () => {
        if (!listagem) return;
        setEnderecoInput(listagem.caminho);
        setEditandoEndereco(true);
        requestAnimationFrame(() => {
          enderecoRef.current?.focus();
          enderecoRef.current?.select();
        });
      },
    },
    {
      id: "exp-newfolder",
      combo: "ctrl+shift+n",
      keys: "Ctrl+Shift+N",
      label: "Criar nova pasta",
      action: () => {
        if (!listagem) return;
        setNovaPastaNome("Nova pasta");
        setModalNovaPasta(true);
      },
    },
    {
      id: "exp-preview",
      combo: "alt+p",
      keys: "Alt+P",
      label: "Mostrar/ocultar painel de pré-visualização",
      action: togglePreview,
    },
    {
      id: "exp-selectall",
      combo: "ctrl+a",
      keys: "Ctrl+A",
      label: "Selecionar todos os itens",
      action: () => setSelecionados(itensVisiveis.map((i) => i.caminho)),
      allowInInput: false,
    },
    {
      id: "exp-copy",
      combo: "ctrl+c",
      keys: "Ctrl+C",
      label: "Copiar selecionados",
      action: () => acaoCopiar(false),
      allowInInput: false,
    },
    {
      id: "exp-cut",
      combo: "ctrl+x",
      keys: "Ctrl+X",
      label: "Recortar selecionados",
      action: () => acaoCopiar(true),
      allowInInput: false,
    },
    {
      id: "exp-paste",
      combo: "ctrl+v",
      keys: "Ctrl+V",
      label: "Colar na pasta atual",
      action: () => {
        acaoColar();
      },
      allowInInput: false,
    },
    {
      id: "exp-rename",
      combo: "f2",
      keys: "F2",
      label: "Renomear item selecionado",
      action: () => {
        if (itemUnico) {
          setModalRenomear(itemUnico);
          setRenomearNome(itemUnico.nome);
        }
      },
      allowInInput: false,
    },
    {
      id: "exp-delete",
      combo: "delete",
      keys: "Del",
      label: "Excluir selecionado(s)",
      action: () => {
        if (itensSelecionadosObj.length > 0) {
          setModalExcluir(itensSelecionadosObj);
        }
      },
      allowInInput: false,
    },
    {
      id: "exp-up",
      combo: "backspace",
      keys: "Backspace",
      label: "Subir para a pasta pai",
      action: irAcima,
      allowInInput: false,
    },
    {
      id: "exp-cut-panel",
      combo: "ctrl+e",
      keys: "Ctrl+E",
      label: "Cortar Painel(is) Selecionado(s)",
      action: () => {
        if (paineisSelecionados.length > 0) abrirModalCorte(paineisSelecionados);
      },
      allowInInput: false,
    },
  ]);

  // Navegação por setas (↑/↓) e Enter na lista de arquivos
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalNovaPasta || modalRenomear || modalExcluir || editandoEndereco) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (itensVisiveis.length === 0) return;
        e.preventDefault();
        const curIdx = selecionados.length > 0
          ? itensVisiveis.findIndex((i) => i.caminho === selecionados[selecionados.length - 1])
          : -1;
        const nextIdx =
          e.key === "ArrowDown"
            ? Math.min(itensVisiveis.length - 1, curIdx + 1)
            : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1);
        const alvo = itensVisiveis[nextIdx];
        if (alvo) {
          setSelecionados([alvo.caminho]);
          setUltimoAnchor(alvo.caminho);
        }
      } else if (e.key === "Enter" && itemUnico) {
        e.preventDefault();
        abrirItem(itemUnico);
      } else if (e.key === "F5") {
        e.preventDefault();
        atualizar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    itensVisiveis,
    selecionados,
    itemUnico,
    abrirItem,
    atualizar,
    modalNovaPasta,
    modalRenomear,
    modalExcluir,
    editandoEndereco,
  ]);

  const tamanhoSelecionados = useMemo(
    () => itensSelecionadosObj.reduce((acc, i) => acc + i.tamanho_bytes, 0),
    [itensSelecionadosObj]
  );

  const pastaAtualFavorita = listagem ? config.favoritos.includes(listagem.caminho) : false;

  const raizesPcp = raizes.filter((r) => r.grupo === "pcp");
  const raizesUsuario = raizes.filter((r) => r.grupo === "usuario");
  const raizesUnidade = raizes.filter((r) => r.grupo === "unidade");

  return (
    <div className="h-full flex flex-col bg-[#f8f9fa] dark:bg-[#09090b] overflow-hidden">
      {/* Cabeçalho compacto */}
      <div className="px-4 pt-3 pb-2 bg-white dark:bg-[#0e0e11] border-b border-slate-200 dark:border-zinc-800 shrink-0">
        <PageHeader
          icon={<FolderOpen className="w-4 h-4 text-slate-700 dark:text-zinc-300" />}
          title="Explorer de Arquivos"
          badge="EXP-02"
          subtitle="Navegação local e rede (Z:\) com operações estilo Windows Explorer e inspeção RIP"
          right={
            listagem && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleFavorito(listagem.caminho)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    pastaAtualFavorita
                      ? "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400"
                      : "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800"
                  }`}
                  title={pastaAtualFavorita ? "Desafixar pasta atual do Acesso Rápido" : "Fixar pasta atual no Acesso Rápido"}
                >
                  {pastaAtualFavorita ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                  <span>{pastaAtualFavorita ? "DESAFIXAR" : "FIXAR"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => revelarNoSistema(listagem.caminho)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 text-[11px] font-mono font-semibold cursor-pointer transition-colors"
                  title="Abrir pasta atual no gerenciador de arquivos do sistema"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>EXPLORER SO</span>
                </button>
              </div>
            )
          }
        />

        {/* Barra de Abas estilo Windows 11 Explorer */}
        <ExplorerTabBar
          abas={abas}
          abaAtivaId={abaAtivaId}
          onSelecionar={selecionarAba}
          onFechar={fecharAba}
          onNovaAba={() => abrirEmNovaAba()}
        />

        {/* Barra de Navegação + Endereço (Breadcrumbs / Input) + Busca */}
        <div className="mt-2.5 flex items-center gap-2">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={irVoltar}
              disabled={!podeVoltar}
              className="p-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              title="Voltar"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={irAvancar}
              disabled={!podeAvancar}
              className="p-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              title="Avançar"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={irAcima}
              disabled={!listagem?.pai}
              className="p-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              title="Subir um nível (Backspace)"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={atualizar}
              className="p-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              title="Atualizar (F5 / Ctrl+R)"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregando ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Barra de Endereço estilo Windows */}
          <div
            className="flex-1 min-w-0 h-8 rounded border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 flex items-center px-2 overflow-hidden cursor-text"
            onClick={() => {
              if (!editandoEndereco && listagem) {
                setEnderecoInput(listagem.caminho);
                setEditandoEndereco(true);
                requestAnimationFrame(() => {
                  enderecoRef.current?.focus();
                  enderecoRef.current?.select();
                });
              }
            }}
            title="Clique ou pressione Alt+D para digitar um caminho"
          >
            {editandoEndereco ? (
              <form
                className="w-full flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (enderecoInput.trim()) carregarDiretorio(enderecoInput.trim());
                }}
              >
                <input
                  ref={enderecoRef}
                  type="text"
                  value={enderecoInput}
                  onChange={(e) => setEnderecoInput(e.target.value)}
                  onBlur={() => setEditandoEndereco(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditandoEndereco(false);
                    }
                  }}
                  className="w-full bg-transparent text-xs font-mono text-slate-900 dark:text-zinc-100 outline-none select-text"
                />
              </form>
            ) : (
              <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar w-full">
                {listagem?.breadcrumbs.map((b, idx) => (
                  <div key={b.caminho} className="flex items-center shrink-0">
                    {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400 dark:text-zinc-600 mx-0.5" />}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        carregarDiretorio(b.caminho);
                      }}
                      className="px-1.5 py-0.5 rounded text-xs font-mono text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
                    >
                      {b.nome}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Busca na pasta + Busca por Imagem */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative w-48 sm:w-56 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={buscaRef}
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Filtrar (Ctrl+F)"
                className="w-full h-8 pl-8 pr-7 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setModalBuscaImagem(true)}
              className={`h-8 px-2.5 rounded border flex items-center gap-1.5 text-xs font-mono transition-colors cursor-pointer ${
                scoresSimilaridade
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold"
                  : "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
              }`}
              title="Buscar por imagem / foto de referência (ou cole com Ctrl+V)"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">BUSCAR FOTO</span>
            </button>
          </div>
        </div>

        {/* Barra de Comandos (Ribbon compacto) */}
        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setNovaPastaNome("Nova pasta");
                setModalNovaPasta(true);
              }}
              disabled={!listagem || operando}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
              title="Nova pasta (Ctrl+Shift+N)"
            >
              <FolderPlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>NOVA PASTA</span>
            </button>

            <span className="h-4 w-px bg-slate-200 dark:bg-zinc-800 mx-0.5" />

            <button
              type="button"
              onClick={() => acaoCopiar(false)}
              disabled={itensSelecionadosObj.length === 0 || operando}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
              title="Copiar (Ctrl+C)"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>COPIAR</span>
            </button>
            <button
              type="button"
              onClick={() => acaoCopiar(true)}
              disabled={itensSelecionadosObj.length === 0 || operando}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
              title="Recortar (Ctrl+X)"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>RECORTAR</span>
            </button>
            <button
              type="button"
              onClick={acaoColar}
              disabled={!clipboard || !listagem || operando}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition-colors disabled:opacity-35 cursor-pointer ${
                clipboard
                  ? "border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                  : "border-transparent text-slate-700 dark:text-zinc-300"
              }`}
              title="Colar na pasta atual (Ctrl+V)"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>
                COLAR{clipboard ? ` (${clipboard.caminhos.length})` : ""}
              </span>
            </button>

            <span className="h-4 w-px bg-slate-200 dark:bg-zinc-800 mx-0.5" />

            <button
              type="button"
              onClick={() => {
                if (itemUnico) {
                  setModalRenomear(itemUnico);
                  setRenomearNome(itemUnico.nome);
                }
              }}
              disabled={!itemUnico || operando}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
              title="Renomear (F2)"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>RENOMEAR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (itensSelecionadosObj.length > 0) setModalExcluir(itensSelecionadosObj);
              }}
              disabled={itensSelecionadosObj.length === 0 || operando}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-transparent hover:border-red-300 dark:hover:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400 disabled:opacity-35 cursor-pointer"
              title="Excluir (Del)"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>EXCLUIR</span>
            </button>

            <span className="h-4 w-px bg-slate-200 dark:bg-zinc-800 mx-0.5" />

            {/* Ação de Produção: Cortar Painéis direto pelo Explorer */}
            <button
              type="button"
              onClick={() => abrirModalCorte(paineisSelecionados)}
              disabled={paineisSelecionados.length === 0 || operando}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border font-bold transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                paineisSelecionados.length > 0
                  ? "border-emerald-600 bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs"
                  : "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400"
              }`}
              title="Cortar painel(is) selecionado(s) direto nesta pasta sem mover arquivos (Ctrl+E)"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>
                CORTAR PAINEL{paineisSelecionados.length > 0 ? ` (${paineisSelecionados.length})` : ""}
              </span>
            </button>

            <span className="h-4 w-px bg-slate-200 dark:bg-zinc-800 mx-0.5" />

            {/* Sentinela de Pasta: Monitoramento de novos arquivos salvos */}
            <button
              type="button"
              onClick={alternarMonitoramento}
              disabled={!listagem || operando}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-semibold transition-all cursor-pointer ${
                pastaMonitorada
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
              }`}
              title={
                pastaMonitorada
                  ? `Monitorando novos arquivos em: ${pastaMonitorada}. Clique para pausar.`
                  : "Ativar alerta sonoro e notificação quando um novo arquivo for salvo nesta pasta"
              }
            >
              <Bell className={`w-3.5 h-3.5 ${pastaMonitorada ? "text-emerald-600 dark:text-emerald-400 animate-bounce" : ""}`} />
              <span>{pastaMonitorada ? "MONITORANDO" : "MONITORAR"}</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleOcultos}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer ${
                config.mostrar_ocultos
                  ? "border-slate-400 dark:border-zinc-600 bg-slate-200/70 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                  : "border-transparent text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              }`}
              title="Mostrar/ocultar arquivos ocultos"
            >
              {config.mostrar_ocultos ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>OCULTOS</span>
            </button>

            <div className="flex items-center rounded border border-slate-200 dark:border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setModoVisao("lista")}
                className={`p-1 cursor-pointer ${
                  config.modo_visao === "lista"
                    ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900"
                    : "bg-white dark:bg-zinc-900 text-slate-500 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
                title="Visualização em Lista Detalhada"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setModoVisao("grade")}
                className={`p-1 cursor-pointer ${
                  config.modo_visao === "grade"
                    ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900"
                    : "bg-white dark:bg-zinc-900 text-slate-500 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
                title="Visualização em Grade de Ícones"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={togglePreview}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer ${
                config.mostrar_preview
                  ? "border-slate-400 dark:border-zinc-600 bg-slate-200/70 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                  : "border-transparent text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              }`}
              title="Alternar painel de pré-visualização e inspeção RIP (Alt+P)"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span>DETALHES</span>
            </button>
          </div>
        </div>
      </div>

      {/* Banner de alerta: Novo arquivo salvo em tempo real */}
      {novoArquivoAlerta && (
        <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-mono flex items-center justify-between shadow-md shrink-0 animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2 min-w-0">
            <BellRing className="w-4 h-4 animate-bounce shrink-0" />
            <span className="truncate">
              <strong>NOVO ARQUIVO SALVO:</strong> {novoArquivoAlerta.nome} ({formatBytes(novoArquivoAlerta.tamanho_bytes)})
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {ehCortavel({ nome: novoArquivoAlerta.nome, eh_pasta: false } as any) && (
              <button
                type="button"
                onClick={() => {
                  const it: ExplorerItem = {
                    caminho: novoArquivoAlerta.caminho,
                    nome: novoArquivoAlerta.nome,
                    eh_pasta: false,
                    extensao: novoArquivoAlerta.extensao,
                    tamanho_bytes: novoArquivoAlerta.tamanho_bytes,
                    modificado_ms: Date.now(),
                    modificado_fmt: "Agora",
                    oculto: false,
                  };
                  abrirModalCorte([it]);
                }}
                className="px-2.5 py-0.5 rounded bg-white text-emerald-800 font-bold hover:bg-emerald-100 cursor-pointer shadow-xs"
              >
                ✂ CORTAR PAINEL
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const it: ExplorerItem = {
                  caminho: novoArquivoAlerta.caminho,
                  nome: novoArquivoAlerta.nome,
                  eh_pasta: false,
                  extensao: novoArquivoAlerta.extensao,
                  tamanho_bytes: novoArquivoAlerta.tamanho_bytes,
                  modificado_ms: Date.now(),
                  modificado_fmt: "Agora",
                  oculto: false,
                };
                abrirItem(it);
              }}
              className="px-2 py-0.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
            >
              ABRIR
            </button>
            <button
              type="button"
              onClick={() => setNovoArquivoAlerta(null)}
              className="p-1 hover:bg-emerald-700 rounded cursor-pointer opacity-80 hover:opacity-100"
              title="Fechar alerta"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Banner de status: Busca por Imagem (Similaridade Visual) */}
      {scoresSimilaridade && (
        <div className="bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-900/60 px-4 py-1.5 text-xs font-mono flex items-center justify-between text-blue-900 dark:text-blue-200 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">
              Exibindo arquivos ordenados por <strong>similaridade visual</strong> com a foto de referência
            </span>
            {imgReferenciaPreview && (
              <img
                src={imgReferenciaPreview}
                alt="Ref"
                className="w-6 h-6 object-cover rounded border border-blue-300 dark:border-blue-700 shrink-0 ml-1"
              />
            )}
          </div>
          <button
            type="button"
            onClick={limparBuscaImagem}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-blue-300 dark:border-blue-700 hover:bg-blue-100 dark:hover:bg-zinc-800 cursor-pointer text-blue-800 dark:text-blue-200 shrink-0"
          >
            <X className="w-3 h-3" />
            <span>LIMPAR BUSCA VISUAL</span>
          </button>
        </div>
      )}

      {/* Notificação / Toast operacional */}
      {toast && (
        <div
          className={`px-4 py-1.5 text-xs font-mono border-b flex items-center justify-between shrink-0 ${
            toast.tipo === "erro"
              ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300"
              : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <span>{toast.texto}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Corpo principal em 3 painéis (Árvore lateral | Conteúdo | Pré-visualização) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Painel Esquerdo: Acesso Rápido & Unidades */}
        <aside className="w-52 shrink-0 border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e11] overflow-y-auto p-2 space-y-3">
          {/* Atalhos PCP */}
          <div>
            <div className="px-2 pb-1 text-[9px] font-mono font-bold tracking-wider text-slate-400 dark:text-zinc-500 uppercase">
              PRODUÇÃO PCP
            </div>
            <div className="space-y-0.5">
              {raizesPcp.map((r) => {
                const ativo = listagem?.caminho === r.caminho;
                return (
                  <button
                    key={r.caminho}
                    type="button"
                    disabled={!r.existe}
                    onClick={() => carregarDiretorio(r.caminho)}
                    onAuxClick={(e) => {
                      if (e.button === 1 && r.existe) {
                        e.preventDefault();
                        abrirEmNovaAba(r.caminho);
                      }
                    }}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      ativo
                        ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold"
                        : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70"
                    }`}
                    title={r.existe ? r.caminho : `${r.caminho} (não encontrado)`}
                  >
                    <RaizIcon icone={r.icone} />
                    <span className="truncate">{r.nome}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Favoritos Fixados */}
          {config.favoritos.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[9px] font-mono font-bold tracking-wider text-slate-400 dark:text-zinc-500 uppercase flex items-center gap-1">
                <Star className="w-2.5 h-2.5 text-amber-500" />
                <span>FAVORITOS</span>
              </div>
              <div className="space-y-0.5">
                {config.favoritos.map((fav) => {
                  const ativo = listagem?.caminho === fav;
                  return (
                    <div key={fav} className="group flex items-center">
                      <button
                        type="button"
                        onClick={() => carregarDiretorio(fav)}
                        onAuxClick={(e) => {
                          if (e.button === 1) {
                            e.preventDefault();
                            abrirEmNovaAba(fav);
                          }
                        }}
                        className={`flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left cursor-pointer transition-colors ${
                          ativo
                            ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold"
                            : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70"
                        }`}
                        title={fav}
                      >
                        <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{nomeDaPasta(fav)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavorito(fav)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                        title="Desafixar"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pastas do Usuário */}
          {raizesUsuario.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[9px] font-mono font-bold tracking-wider text-slate-400 dark:text-zinc-500 uppercase">
                ACESSO RÁPIDO
              </div>
              <div className="space-y-0.5">
                {raizesUsuario.map((r) => {
                  const ativo = listagem?.caminho === r.caminho;
                  return (
                    <button
                      key={r.caminho}
                      type="button"
                      disabled={!r.existe}
                      onClick={() => carregarDiretorio(r.caminho)}
                      onAuxClick={(e) => {
                        if (e.button === 1 && r.existe) {
                          e.preventDefault();
                          abrirEmNovaAba(r.caminho);
                        }
                      }}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left cursor-pointer transition-colors disabled:opacity-40 ${
                        ativo
                          ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold"
                          : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70"
                      }`}
                      title={r.caminho}
                    >
                      <RaizIcon icone={r.icone} />
                      <span className="truncate">{r.nome}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Unidades / Discos */}
          {raizesUnidade.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[9px] font-mono font-bold tracking-wider text-slate-400 dark:text-zinc-500 uppercase">
                ESTE COMPUTADOR
              </div>
              <div className="space-y-0.5">
                {raizesUnidade.map((r) => {
                  const ativo = listagem?.caminho === r.caminho;
                  return (
                    <button
                      key={r.caminho}
                      type="button"
                      onClick={() => carregarDiretorio(r.caminho)}
                      onAuxClick={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          abrirEmNovaAba(r.caminho);
                        }
                      }}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left cursor-pointer transition-colors ${
                        ativo
                          ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold"
                          : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70"
                      }`}
                      title={r.caminho}
                    >
                      <HardDrive className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400 shrink-0" />
                      <span className="truncate font-mono">{r.nome}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* Painel Central: Lista Detalhada ou Grade */}
        <section
          className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#111115] overflow-hidden"
          onClick={() => setSelecionados([])}
          onContextMenu={(e) => {
            e.preventDefault();
            setCtxMenu({ x: e.clientX, y: e.clientY, item: null });
          }}
        >
          {erro ? (
            <div className="m-4 p-4 rounded border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-mono flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{erro}</span>
            </div>
          ) : config.modo_visao === "lista" ? (
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0e0e11] border-b border-slate-200 dark:border-zinc-800 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-2 pl-3 pr-2 font-semibold">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          alternarOrdem("nome");
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        NOME
                        {sortKey === "nome" &&
                          (sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                      </button>
                    </th>
                    <th className="py-2 px-2 font-semibold w-36">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          alternarOrdem("modificado");
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        MODIFICADO
                        {sortKey === "modificado" &&
                          (sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                      </button>
                    </th>
                    <th className="py-2 px-2 font-semibold w-36">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          alternarOrdem("tipo");
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        TIPO
                        {sortKey === "tipo" &&
                          (sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                      </button>
                    </th>
                    <th className="py-2 pl-2 pr-3 font-semibold text-right w-28">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          alternarOrdem("tamanho");
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        TAMANHO
                        {sortKey === "tamanho" &&
                          (sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/50 text-xs">
                  {itensVisiveis.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center font-mono text-xs text-slate-400 dark:text-zinc-500">
                        {carregando ? "Carregando diretório..." : busca ? "Nenhum item corresponde ao filtro." : "Esta pasta está vazia."}
                      </td>
                    </tr>
                  ) : (
                    itensVisiveis.map((item) => {
                      const sel = selecionados.includes(item.caminho);
                      const recortado = clipboard?.mover && clipboard.caminhos.includes(item.caminho);
                      const thumbInfo = thumbMap[item.caminho];
                      const tagPlaca = extrairTagPlaca(item.nome);
                      const isImg = !item.eh_pasta && IMAGE_EXTS.has(item.extensao);
                      return (
                        <tr
                          key={item.caminho}
                          data-thumb-path={isImg ? item.caminho : undefined}
                          onClick={(e) => selecionarItem(item, e)}
                          onAuxClick={(e) => {
                            if (e.button === 1 && item.eh_pasta) {
                              e.preventDefault();
                              e.stopPropagation();
                              abrirEmNovaAba(item.caminho);
                            }
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            abrirItem(item);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!selecionados.includes(item.caminho)) {
                              setSelecionados([item.caminho]);
                              setUltimoAnchor(item.caminho);
                            }
                            setCtxMenu({ x: e.clientX, y: e.clientY, item });
                          }}
                          className={`cursor-pointer transition-colors ${
                            sel
                              ? "bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100"
                              : "hover:bg-slate-50 dark:hover:bg-zinc-800/40 text-slate-800 dark:text-zinc-200"
                          } ${recortado || item.oculto ? "opacity-55" : ""}`}
                        >
                          <td className="py-1.5 pl-3 pr-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={sel}
                                onChange={() => {}}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelecionados((prev) =>
                                    prev.includes(item.caminho)
                                      ? prev.filter((c) => c !== item.caminho)
                                      : [...prev, item.caminho]
                                  );
                                  setUltimoAnchor(item.caminho);
                                }}
                                className="rounded accent-blue-600 cursor-pointer shrink-0"
                              />
                              {thumbInfo?.miniatura_data_url ? (
                                <img
                                  src={thumbInfo.miniatura_data_url}
                                  alt={item.nome}
                                  decoding="async"
                                  className="w-7 h-7 object-contain rounded-xs bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shrink-0"
                                />
                              ) : (
                                <ItemIcon item={item} className="w-4 h-4 shrink-0" />
                              )}
                              <span className="truncate font-medium">{item.nome}</span>
                              {tagPlaca && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-[9px] font-mono font-bold text-amber-800 dark:text-amber-300 shrink-0">
                                  {tagPlaca}
                                </span>
                              )}
                              {scoresSimilaridade && scoresSimilaridade[item.caminho] !== undefined && (
                                <span className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold shrink-0 shadow-2xs ${
                                  scoresSimilaridade[item.caminho] >= 85
                                    ? "bg-emerald-600 text-white"
                                    : scoresSimilaridade[item.caminho] >= 65
                                    ? "bg-blue-600 text-white"
                                    : "bg-slate-500 text-white"
                                }`}>
                                  {scoresSimilaridade[item.caminho].toFixed(0)}% similar
                                </span>
                              )}
                              {thumbInfo && (
                                <span className="text-[10px] font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                                  {thumbInfo.largura_cm.toFixed(0)}×{thumbInfo.altura_cm.toFixed(0)}cm
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                            {item.modificado_fmt}
                          </td>
                          <td className="py-1.5 px-2 text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                            {tipoLabel(item)}
                          </td>
                          <td className="py-1.5 pl-2 pr-3 font-mono text-[11px] tabular-nums text-right text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                            {item.eh_pasta ? "—" : formatBytes(item.tamanho_bytes)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            /* Modo Grade de Miniaturas (Estilo Windows Explorer) */
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-3">
              {itensVisiveis.length === 0 ? (
                <div className="py-12 text-center font-mono text-xs text-slate-400 dark:text-zinc-500">
                  {carregando ? "Carregando diretório..." : busca ? "Nenhum item corresponde ao filtro." : "Esta pasta está vazia."}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3">
                  {itensVisiveis.map((item) => {
                    const sel = selecionados.includes(item.caminho);
                    const recortado = clipboard?.mover && clipboard.caminhos.includes(item.caminho);
                    const thumbInfo = thumbMap[item.caminho];
                    const tagPlaca = extrairTagPlaca(item.nome);
                    const cortavel = ehCortavel(item);
                    const isImg = !item.eh_pasta && IMAGE_EXTS.has(item.extensao);

                    return (
                      <div
                        key={item.caminho}
                        data-thumb-path={isImg ? item.caminho : undefined}
                        style={{ contentVisibility: "auto", containIntrinsicSize: "160px 180px" }}
                        onClick={(e) => selecionarItem(item, e)}
                        onAuxClick={(e) => {
                          if (e.button === 1 && item.eh_pasta) {
                            e.preventDefault();
                            e.stopPropagation();
                            abrirEmNovaAba(item.caminho);
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          abrirItem(item);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!selecionados.includes(item.caminho)) {
                            setSelecionados([item.caminho]);
                            setUltimoAnchor(item.caminho);
                          }
                          setCtxMenu({ x: e.clientX, y: e.clientY, item });
                        }}
                        className={`group relative p-2 rounded-md border flex flex-col items-center text-center gap-1.5 cursor-pointer transition-all ${
                          sel
                            ? "border-blue-500 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/50 ring-1 ring-blue-500/40 shadow-xs"
                            : "border-slate-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900/40 hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-50/80 dark:hover:bg-zinc-900"
                        } ${recortado || item.oculto ? "opacity-55" : ""}`}
                        title={
                          thumbInfo
                            ? `${item.nome}\n${thumbInfo.largura_cm.toFixed(1)} × ${thumbInfo.altura_cm.toFixed(1)} cm (${thumbInfo.dpi_x} DPI)`
                            : item.nome
                        }
                      >
                        {/* Checkbox de seleção rápida (estilo Windows Explorer) */}
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelecionados((prev) =>
                              prev.includes(item.caminho)
                                ? prev.filter((c) => c !== item.caminho)
                                : [...prev, item.caminho]
                            );
                            setUltimoAnchor(item.caminho);
                          }}
                          className={`absolute top-2 left-2 z-10 w-5 h-5 rounded flex items-center justify-center border transition-opacity ${
                            sel
                              ? "opacity-100 bg-blue-600 border-blue-600 text-white"
                              : "opacity-0 group-hover:opacity-100 bg-white/90 dark:bg-zinc-900/90 border-slate-300 dark:border-zinc-600 text-transparent hover:border-blue-500"
                          }`}
                          title="Selecionar item"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </div>

                        {/* Badge de Placa já cortada (P01, P02...) ou botão rápido de cortar no hover */}
                        {tagPlaca ? (
                          <span className="absolute top-2 right-2 z-10 px-1.5 py-0.5 rounded bg-amber-500/90 text-white font-mono text-[9px] font-bold shadow-xs">
                            {tagPlaca}
                          </span>
                        ) : cortavel ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelecionados([item.caminho]);
                              abrirModalCorte([item]);
                            }}
                            className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[9px] font-bold flex items-center gap-1 shadow-sm cursor-pointer transition-opacity"
                            title="Cortar este painel agora"
                          >
                            <Scissors className="w-2.5 h-2.5" />
                            <span>CORTAR</span>
                          </button>
                        ) : null}

                        {/* Quadro da Miniatura Proporcional */}
                        <div className="w-full h-28 rounded bg-slate-100/70 dark:bg-zinc-950/70 border border-slate-100 dark:border-zinc-800/60 flex items-center justify-center p-1.5 overflow-hidden relative">
                          {scoresSimilaridade && scoresSimilaridade[item.caminho] !== undefined && (
                            <span className={`absolute top-1 left-1 z-10 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold shadow-xs ${
                              scoresSimilaridade[item.caminho] >= 85
                                ? "bg-emerald-600 text-white"
                                : scoresSimilaridade[item.caminho] >= 65
                                ? "bg-blue-600 text-white"
                                : "bg-slate-600 text-white"
                            }`}>
                              {scoresSimilaridade[item.caminho].toFixed(0)}%
                            </span>
                          )}
                          {isImg && thumbInfo?.miniatura_data_url ? (
                            <img
                              src={thumbInfo.miniatura_data_url}
                              alt={item.nome}
                              className="max-w-full max-h-full object-contain drop-shadow-xs select-none"
                              loading="lazy"
                            />
                          ) : isImg && !thumbInfo ? (
                            <div className="flex flex-col items-center justify-center gap-1 text-slate-400 dark:text-zinc-600">
                              <ItemIcon item={item} className="w-8 h-8 opacity-60 animate-pulse" />
                              <span className="text-[9px] font-mono">...</span>
                            </div>
                          ) : (
                            <ItemIcon item={item} className="w-12 h-12" />
                          )}
                        </div>

                        {/* Nome do Arquivo */}
                        <span className="w-full text-[11px] font-medium text-slate-800 dark:text-zinc-200 line-clamp-2 break-words leading-tight px-0.5">
                          {item.nome}
                        </span>

                        {/* Rodapé com Dimensões em cm (se imagem) e Tamanho */}
                        {!item.eh_pasta && (
                          <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 mt-auto">
                            {thumbInfo && (
                              <span className="font-semibold text-blue-700 dark:text-blue-400">
                                {thumbInfo.largura_cm.toFixed(0)}×{thumbInfo.altura_cm.toFixed(0)}cm
                              </span>
                            )}
                            {thumbInfo && <span>•</span>}
                            <span>{formatBytes(item.tamanho_bytes)}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Painel Direito: Pré-visualização e Inspeção Técnica RIP */}
        {config.mostrar_preview && (
          <aside className="w-72 shrink-0 border-l border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#0e0e11] overflow-y-auto p-3 flex flex-col gap-3">
            <div className="text-[10px] font-mono font-bold tracking-wider text-slate-400 dark:text-zinc-500 uppercase">
              DETALHES & INSPEÇÃO RIP
            </div>

            {itensSelecionadosObj.length === 0 ? (
              <div className="text-xs font-mono text-slate-400 dark:text-zinc-500 py-8 text-center">
                Selecione um arquivo ou pasta para inspecionar.
              </div>
            ) : itensSelecionadosObj.length > 1 ? (
              <div className="space-y-2.5 text-xs font-mono">
                <div className="p-3 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-zinc-100">
                    {itensSelecionadosObj.length} itens selecionados
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                    Pastas: {itensSelecionadosObj.filter((i) => i.eh_pasta).length} • Arquivos:{" "}
                    {itensSelecionadosObj.filter((i) => !i.eh_pasta).length}
                  </div>
                  <div className="text-[11px] text-slate-700 dark:text-zinc-300 tabular-nums">
                    Tamanho somado: <b>{formatBytes(tamanhoSelecionados)}</b>
                  </div>
                </div>

                {paineisSelecionados.length > 0 && (
                  <button
                    type="button"
                    onClick={() => abrirModalCorte(paineisSelecionados)}
                    className="w-full py-2 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-2xs transition-colors"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>CORTAR {paineisSelecionados.length} PAINEL(IS)</span>
                  </button>
                )}
              </div>
            ) : itemUnico ? (
              <div className="space-y-3">
                {/* Preview visual */}
                <div className="rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 flex flex-col items-center justify-center min-h-[140px]">
                  {IMAGE_EXTS.has(itemUnico.extensao) && !itemUnico.eh_pasta ? (
                    previewLoading ? (
                      <div className="flex flex-col items-center gap-2 text-xs font-mono text-slate-400">
                        <RefreshCw className="w-5 h-5 animate-spin" />
                        <span>Lendo cabeçalho...</span>
                      </div>
                    ) : previewInfo?.miniatura_data_url ? (
                      <img
                        src={previewInfo.miniatura_data_url}
                        alt={itemUnico.nome}
                        className="max-h-44 max-w-full object-contain rounded-xs border border-slate-200 dark:border-zinc-800"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-center">
                        <ItemIcon item={itemUnico} className="w-10 h-10" />
                        <span className="text-[10px] font-mono text-slate-400">
                          {previewErro ? "Prévia indisponível" : "Arquivo grande (>180 MB) — cabeçalho lido"}
                        </span>
                      </div>
                    )
                  ) : (
                    <ItemIcon item={itemUnico} className="w-12 h-12" />
                  )}
                </div>

                {/* Nome e ações rápidas */}
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-zinc-100 break-all leading-snug">
                    {itemUnico.nome}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 mt-0.5">
                    {tipoLabel(itemUnico)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => abrirItem(itemUnico)}
                    className="flex-1 px-2.5 py-1.5 rounded border border-slate-900 dark:border-zinc-100 bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 text-[11px] font-mono font-semibold cursor-pointer hover:opacity-90"
                  >
                    ABRIR
                  </button>
                  <button
                    type="button"
                    onClick={() => copiarCaminho(itemUnico.caminho)}
                    className="p-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                    title="Copiar caminho completo"
                  >
                    {copiadoCaminho ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => revelarNoSistema(itemUnico.caminho)}
                    className="p-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                    title="Revelar no Explorer do sistema"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                {ehCortavel(itemUnico) && (
                  <button
                    type="button"
                    onClick={() => abrirModalCorte([itemUnico])}
                    className="w-full py-2 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-2xs transition-colors"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>CORTAR ESTE PAINEL</span>
                  </button>
                )}

                {/* Metadados RIP (para imagens) */}
                {previewInfo && (
                  <div className="rounded border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/20 p-2.5 space-y-1.5 font-mono text-[11px]">
                    <div className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                      TELEMETRIA DE IMPRESSÃO
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-zinc-400">MEDIDA:</span>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                        {previewInfo.largura_cm.toFixed(1)} × {previewInfo.altura_cm.toFixed(1)} cm
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-zinc-400">PIXELS:</span>
                      <span className="tabular-nums text-slate-800 dark:text-zinc-200">
                        {previewInfo.largura_px} × {previewInfo.altura_px}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-zinc-400">DPI:</span>
                      <span className="tabular-nums text-slate-800 dark:text-zinc-200">
                        {previewInfo.dpi_x} × {previewInfo.dpi_y}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-zinc-400">COR / ICC:</span>
                      <span className="text-slate-800 dark:text-zinc-200">
                        {previewInfo.modo_cor} ·{" "}
                        <b className={previewInfo.tem_icc ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}>
                          {previewInfo.tem_icc ? "ICC" : "—"}
                        </b>
                      </span>
                    </div>
                  </div>
                )}

                {/* Propriedades padrão */}
                <div className="rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 divide-y divide-slate-100 dark:divide-zinc-800/60 font-mono text-[11px]">
                  {!itemUnico.eh_pasta && (
                    <div className="px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-400 dark:text-zinc-500">TAMANHO</span>
                      <span className="tabular-nums font-semibold text-slate-800 dark:text-zinc-200">
                        {formatBytes(itemUnico.tamanho_bytes)}
                      </span>
                    </div>
                  )}
                  <div className="px-2.5 py-1.5 flex justify-between">
                    <span className="text-slate-400 dark:text-zinc-500">MODIFICADO</span>
                    <span className="tabular-nums text-slate-700 dark:text-zinc-300">{itemUnico.modificado_fmt}</span>
                  </div>
                  <div className="px-2.5 py-1.5 space-y-0.5">
                    <div className="text-slate-400 dark:text-zinc-500">CAMINHO</div>
                    <div className="text-[10px] text-slate-600 dark:text-zinc-400 break-all select-text">
                      {itemUnico.caminho}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </aside>
        )}
      </div>

      {/* Barra de Status do Explorer */}
      <div className="h-6 shrink-0 px-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
        <div className="flex items-center gap-3">
          <span>
            {itensVisiveis.length} item(ns)
            {listagem && !busca && ` (${listagem.total_pastas} pastas, ${listagem.total_arquivos} arquivos)`}
          </span>
          {itensSelecionadosObj.length > 0 && (
            <>
              <span className="text-slate-300 dark:text-zinc-700">|</span>
              <span className="text-slate-800 dark:text-zinc-200 font-semibold">
                {itensSelecionadosObj.length} selecionado(s)
                {tamanhoSelecionados > 0 && ` (${formatBytes(tamanhoSelecionados)})`}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          {clipboard && (
            <span className="text-blue-600 dark:text-blue-400 font-semibold">
              {clipboard.mover ? "RECORTADO" : "COPIADO"}: {clipboard.caminhos.length} item(ns)
            </span>
          )}
          {listagem && <span>TOTAL PASTA: {formatBytes(listagem.tamanho_total)}</span>}
        </div>
      </div>

      {/* Menu de Contexto (Botão Direito) */}
      {ctxMenu && (
        <div
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 220),
            top: Math.min(ctxMenu.y, window.innerHeight - 280),
          }}
          className="fixed z-50 w-52 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#141418] shadow-xl py-1 text-xs font-mono"
          onClick={(e) => e.stopPropagation()}
        >
          {ctxMenu.item ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const it = ctxMenu.item!;
                  setCtxMenu(null);
                  abrirItem(it);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between font-semibold cursor-pointer"
              >
                <span>Abrir</span>
                <span className="text-[10px] text-slate-400">Enter</span>
              </button>
              {ctxMenu.item.eh_pasta && (
                <button
                  type="button"
                  onClick={() => {
                    const it = ctxMenu.item!;
                    setCtxMenu(null);
                    abrirEmNovaAba(it.caminho);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
                >
                  <span>Abrir em nova aba</span>
                  <span className="text-[10px] text-slate-400">Meio</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const it = ctxMenu.item!;
                  setCtxMenu(null);
                  revelarNoSistema(it.caminho);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Abrir no Explorer do SO
              </button>
              {!ctxMenu.item.eh_pasta && (
                <button
                  type="button"
                  onClick={() => {
                    const it = ctxMenu.item!;
                    setCtxMenu(null);
                    setModalEnviarZap(it);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 font-semibold cursor-pointer"
                >
                  Enviar no WhatsApp
                </button>
              )}
              {(paineisSelecionados.length > 0 || ehCortavel(ctxMenu.item)) && (
                <>
                  <div className="my-1 border-t border-slate-100 dark:border-zinc-800" />
                  <button
                    type="button"
                    onClick={() => {
                      const alvos =
                        paineisSelecionados.length > 0
                          ? paineisSelecionados
                          : ehCortavel(ctxMenu.item!)
                          ? [ctxMenu.item!]
                          : [];
                      setCtxMenu(null);
                      abrirModalCorte(alvos);
                    }}
                    className="w-full px-3 py-1.5 text-left bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5" />
                      <span>
                        Cortar Painel{paineisSelecionados.length > 1 ? ` (${paineisSelecionados.length})` : ""}
                      </span>
                    </span>
                    <span className="text-[10px] opacity-75">Ctrl+E</span>
                  </button>
                </>
              )}
              <div className="my-1 border-t border-slate-100 dark:border-zinc-800" />
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  acaoCopiar(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <span>Copiar</span>
                <span className="text-[10px] text-slate-400">Ctrl+C</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  acaoCopiar(true);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <span>Recortar</span>
                <span className="text-[10px] text-slate-400">Ctrl+X</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const it = ctxMenu.item!;
                  setCtxMenu(null);
                  copiarCaminho(it.caminho);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Copiar caminho
              </button>
              {ctxMenu.item.eh_pasta && (
                <button
                  type="button"
                  onClick={() => {
                    const it = ctxMenu.item!;
                    setCtxMenu(null);
                    toggleFavorito(it.caminho);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {config.favoritos.includes(ctxMenu.item.caminho)
                    ? "Remover dos Favoritos"
                    : "Fixar nos Favoritos"}
                </button>
              )}
              <div className="my-1 border-t border-slate-100 dark:border-zinc-800" />
              <button
                type="button"
                onClick={() => {
                  const it = ctxMenu.item!;
                  setCtxMenu(null);
                  setModalRenomear(it);
                  setRenomearNome(it.nome);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <span>Renomear</span>
                <span className="text-[10px] text-slate-400">F2</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  setModalExcluir(itensSelecionadosObj.length > 0 ? itensSelecionadosObj : [ctxMenu.item!]);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-between cursor-pointer"
              >
                <span>Excluir</span>
                <span className="text-[10px] opacity-70">Del</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  setNovaPastaNome("Nova pasta");
                  setModalNovaPasta(true);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <span>Nova pasta</span>
                <span className="text-[10px] text-slate-400">Ctrl+Shift+N</span>
              </button>
              <button
                type="button"
                disabled={!clipboard}
                onClick={() => {
                  setCtxMenu(null);
                  acaoColar();
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center justify-between cursor-pointer"
              >
                <span>Colar</span>
                <span className="text-[10px] text-slate-400">Ctrl+V</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  atualizar();
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <span>Atualizar</span>
                <span className="text-[10px] text-slate-400">F5</span>
              </button>
            </>
          )}
        </div>
      )}

      <ExplorerModals
        operando={operando}
        modalNovaPasta={modalNovaPasta}
        setModalNovaPasta={setModalNovaPasta}
        novaPastaNome={novaPastaNome}
        setNovaPastaNome={setNovaPastaNome}
        confirmarNovaPasta={confirmarNovaPasta}
        modalRenomear={modalRenomear}
        setModalRenomear={setModalRenomear}
        renomearNome={renomearNome}
        setRenomearNome={setRenomearNome}
        confirmarRenomear={confirmarRenomear}
        modalExcluir={modalExcluir}
        setModalExcluir={setModalExcluir}
        confirmarExcluir={confirmarExcluir}
        modalCortar={modalCortar}
        setModalCortar={setModalCortar}
        cutModo={cutModo}
        setCutModo={setCutModo}
        cutGabarito={cutGabarito}
        setCutGabarito={setCutGabarito}
        cutMedida={cutMedida}
        setCutMedida={setCutMedida}
        cutMedidasLista={cutMedidasLista}
        setCutMedidasLista={setCutMedidasLista}
        cutTipo={cutTipo}
        setCutTipo={setCutTipo}
        cutSobra={cutSobra}
        setCutSobra={setCutSobra}
        cutPad={cutPad}
        setCutPad={setCutPad}
        cutInverter={cutInverter}
        setCutInverter={setCutInverter}
        cutCidade={cutCidade}
        setCutCidade={setCutCidade}
        cutSimulacao={cutSimulacao}
        cutSimulando={cutSimulando}
        cutRodando={cutRodando}
        cutProgresso={cutProgresso}
        cutLogs={cutLogs}
        cutErro={cutErro}
        selecionarGabaritoCorte={selecionarGabaritoCorte}
        abrirNaAbaCortador={abrirNaAbaCortador}
        executarCorteDireto={executarCorteDireto}
        modalBuscaImagem={modalBuscaImagem}
        setModalBuscaImagem={setModalBuscaImagem}
        imgReferenciaPreview={imgReferenciaPreview}
        setImgReferenciaPreview={setImgReferenciaPreview}
        buscandoImagem={buscandoImagem}
        executarBuscaPorImagem={executarBuscaPorImagem}
      />
      <SendWhatsappModal
        item={modalEnviarZap}
        onClose={() => setModalEnviarZap(null)}
        onSucesso={(nomeChat) => mostrarToast("ok", `Arquivo enviado no WhatsApp para ${nomeChat}`)}
        onErro={(msg) => mostrarToast("erro", msg)}
      />
    </div>
  );
}
