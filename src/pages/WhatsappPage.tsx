import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertCircle,
  MessageSquare,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { PageHeader, StatusBadge } from "../components/ui";
import { usePageShortcuts } from "../hooks/useShortcuts";
import {
  FiltroChat,
  WhatsappConfig,
  ZapChat,
  ZapMensagem,
  ZapStatus,
} from "../components/whatsapp/types";
import { ChatSidebar } from "../components/whatsapp/ChatSidebar";
import { ChatConversation } from "../components/whatsapp/ChatConversation";
import { WhatsappConfigModal } from "../components/whatsapp/WhatsappConfigModal";

const MAX_MSGS = 4000;

export function WhatsappPage() {
  const [config, setConfig] = useState<WhatsappConfig>({
    porta: 5050,
    token: "",
    auto_iniciar: false,
    api_url: "",
    api_key: "",
    instancia: "",
  });
  const [status, setStatus] = useState<ZapStatus>({
    rodando: false,
    porta: 0,
    link_webhook: "",
    total_mensagens: 0,
    total_grupos: 0,
    total_chats: 0,
    total_nao_lidas: 0,
    ultima_mensagem_hora: null,
  });

  const [chats, setChats] = useState<ZapChat[]>([]);
  const [mensagens, setMensagens] = useState<ZapMensagem[]>([]);
  const [chatAtivoJid, setChatAtivoJid] = useState<string | null>(null);
  const chatAtivoRef = useRef<string | null>(null);
  useEffect(() => {
    chatAtivoRef.current = chatAtivoJid;
  }, [chatAtivoJid]);

  const [filtro, setFiltro] = useState<FiltroChat>("todos");
  const [busca, setBusca] = useState("");
  const buscaRef = useRef<HTMLInputElement | null>(null);

  const [enviando, setEnviando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [modalNovoChat, setModalNovoChat] = useState(false);
  const [novoTelefone, setNovoTelefone] = useState("");
  const [novoNome, setNovoNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    invoke<WhatsappConfig>("whatsapp_get_config").then(setConfig).catch(() => {});
    invoke<ZapStatus>("whatsapp_status").then(setStatus).catch(() => {});
    invoke<ZapChat[]>("whatsapp_listar_chats")
      .then((lista) => {
        setChats(lista);
        if (lista.length > 0 && !chatAtivoRef.current) {
          setChatAtivoJid(lista[0].jid);
        }
      })
      .catch(() => {});
    invoke<ZapMensagem[]>("whatsapp_historico").then(setMensagens).catch(() => {});

    const unStatus = listen<ZapStatus>("whatsapp-status", (e) => setStatus(e.payload));
    const unChats = listen<ZapChat[]>("whatsapp-chats", (e) => setChats(e.payload));
    const unMsg = listen<ZapMensagem>("whatsapp-mensagem", (e) => {
      const m = e.payload;
      setMensagens((prev) => {
        if (prev.some((x) => x.id === m.id)) return prev;
        const next = [...prev, m];
        return next.length > MAX_MSGS ? next.slice(-MAX_MSGS) : next;
      });
      // Se a mensagem chegou na conversa já aberta, marca como lida imediatamente
      if (chatAtivoRef.current && m.chat_jid === chatAtivoRef.current && !m.from_me) {
        invoke("whatsapp_marcar_lido", { chatJid: m.chat_jid }).catch(() => {});
      }
    });

    return () => {
      unStatus.then((fn) => fn());
      unChats.then((fn) => fn());
      unMsg.then((fn) => fn());
    };
  }, []);

  const selecionarChat = useCallback((chat: ZapChat) => {
    setChatAtivoJid(chat.jid);
    setErro(null);
    if (chat.nao_lidas > 0) {
      invoke<ZapChat[]>("whatsapp_marcar_lido", { chatJid: chat.jid })
        .then(setChats)
        .catch(() => {});
    }
  }, []);

  const chatsFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return chats.filter((c) => {
      if (filtro === "pessoas" && c.eh_grupo) return false;
      if (filtro === "grupos" && !c.eh_grupo) return false;
      if (filtro === "nao_lidas" && c.nao_lidas === 0) return false;
      if (q) {
        return (
          c.nome.toLowerCase().includes(q) ||
          c.jid.toLowerCase().includes(q) ||
          c.ultima_msg.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [chats, filtro, busca]);

  const chatAtivo = useMemo(
    () => chats.find((c) => c.jid === chatAtivoJid) ?? null,
    [chats, chatAtivoJid]
  );

  const mensagensChatAtivo = useMemo(() => {
    if (!chatAtivoJid) return [];
    return mensagens.filter((m) => m.chat_jid === chatAtivoJid);
  }, [mensagens, chatAtivoJid]);

  const temApiConfigurada = Boolean(config.api_url.trim());

  const salvarConfig = useCallback(async (novo: WhatsappConfig) => {
    await invoke("whatsapp_save_config", { payload: novo });
    setConfig(novo);
  }, []);

  const alternarWebhook = useCallback(
    async (cfgAtual: WhatsappConfig) => {
      setErro(null);
      try {
        if (status.rodando) {
          const st = await invoke<ZapStatus>("whatsapp_parar");
          setStatus(st);
        } else {
          await salvarConfig(cfgAtual);
          const st = await invoke<ZapStatus>("whatsapp_iniciar", {
            porta: cfgAtual.porta || 5050,
            token: cfgAtual.token,
            autoIniciar: cfgAtual.auto_iniciar,
          });
          setStatus(st);
        }
      } catch (e) {
        setErro(String(e));
      }
    },
    [status.rodando, salvarConfig]
  );

  const sincronizarGrupos = useCallback(async () => {
    setSincronizando(true);
    setErro(null);
    try {
      const lista = await invoke<ZapChat[]>("whatsapp_sincronizar_grupos");
      setChats(lista);
    } catch (e) {
      setErro(String(e));
    } finally {
      setSincronizando(false);
    }
  }, []);

  const enviarTexto = useCallback(
    async (texto: string, replyTo: ZapMensagem | null) => {
      if (!chatAtivo) return;
      setEnviando(true);
      setErro(null);
      try {
        await invoke<ZapMensagem>("whatsapp_enviar_texto", {
          chatJid: chatAtivo.jid,
          nomeChat: chatAtivo.nome,
          texto,
          replyToId: replyTo?.id ?? null,
          replyPreview: replyTo ? `${replyTo.autor}: ${replyTo.texto.slice(0, 80)}` : null,
        });
      } catch (e) {
        setErro(String(e));
      } finally {
        setEnviando(false);
      }
    },
    [chatAtivo]
  );

  const enviarMidiaArquivo = useCallback(
    async (legenda: string) => {
      if (!chatAtivo) return;
      const selecionado = await open({
        multiple: false,
        title: "Selecionar imagem ou documento para enviar no WhatsApp",
      });
      if (!selecionado || Array.isArray(selecionado)) return;

      setEnviando(true);
      setErro(null);
      try {
        await invoke<ZapMensagem>("whatsapp_enviar_midia", {
          chatJid: chatAtivo.jid,
          nomeChat: chatAtivo.nome,
          fonte: selecionado,
          nomeArquivo: null,
          legenda: legenda.trim() || null,
        });
      } catch (e) {
        setErro(String(e));
      } finally {
        setEnviando(false);
      }
    },
    [chatAtivo]
  );

  const enviarMidiaColada = useCallback(
    async (dataUrl: string, legenda: string) => {
      if (!chatAtivo) return;
      setEnviando(true);
      setErro(null);
      try {
        await invoke<ZapMensagem>("whatsapp_enviar_midia", {
          chatJid: chatAtivo.jid,
          nomeChat: chatAtivo.nome,
          fonte: dataUrl,
          nomeArquivo: `print_${Date.now()}.png`,
          legenda: legenda.trim() || null,
        });
      } catch (e) {
        setErro(String(e));
      } finally {
        setEnviando(false);
      }
    },
    [chatAtivo]
  );

  const criarNovaConversa = useCallback(async () => {
    if (!novoTelefone.trim()) return;
    setErro(null);
    try {
      const chat = await invoke<ZapChat>("whatsapp_iniciar_conversa", {
        telefoneOuJid: novoTelefone.trim(),
        nome: novoNome.trim() || null,
      });
      setModalNovoChat(false);
      setNovoTelefone("");
      setNovoNome("");
      setChatAtivoJid(chat.jid);
    } catch (e) {
      setErro(String(e));
    }
  }, [novoTelefone, novoNome]);

  const alternarFixado = useCallback((jid: string) => {
    invoke<ZapChat[]>("whatsapp_alternar_fixado", { chatJid: jid })
      .then(setChats)
      .catch(() => {});
  }, []);

  const limparHistorico = useCallback(async () => {
    if (
      chats.length > 0 &&
      !window.confirm("Limpar todas as conversas e histórico local do WhatsApp?")
    ) {
      return;
    }
    await invoke("whatsapp_limpar");
    setMensagens([]);
    setChats([]);
    setChatAtivoJid(null);
  }, [chats.length]);

  usePageShortcuts([
    {
      id: "zap-search",
      combo: "ctrl+f",
      keys: "Ctrl+F",
      label: "Buscar conversa",
      action: () => {
        buscaRef.current?.focus();
        buscaRef.current?.select();
      },
    },
    {
      id: "zap-new",
      combo: "ctrl+n",
      keys: "Ctrl+N",
      label: "Nova conversa por número",
      action: () => setModalNovoChat(true),
    },
    {
      id: "zap-attach",
      combo: "ctrl+o",
      keys: "Ctrl+O",
      label: "Anexar arquivo na conversa ativa",
      action: () => {
        if (chatAtivo && temApiConfigurada) enviarMidiaArquivo("");
      },
    },
    {
      id: "zap-filter-1",
      combo: "alt+1",
      keys: "Alt+1",
      label: "Mostrar todas as conversas",
      action: () => setFiltro("todos"),
    },
    {
      id: "zap-filter-2",
      combo: "alt+2",
      keys: "Alt+2",
      label: "Filtrar Pessoas",
      action: () => setFiltro("pessoas"),
    },
    {
      id: "zap-filter-3",
      combo: "alt+3",
      keys: "Alt+3",
      label: "Filtrar Grupos",
      action: () => setFiltro("grupos"),
    },
  ]);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#f4f5f8] dark:bg-[#09090b]">
      {/* Cabeçalho compacto */}
      <div className="px-4 pt-3 pb-2 bg-white dark:bg-[#0e0e11] border-b border-slate-200 dark:border-zinc-800 shrink-0">
        <PageHeader
          icon={<MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          title="WhatsApp // Chat & Evolution Go"
          badge="SRV-03"
          subtitle="Conversas com clientes e grupos, envio de texto/fotos/arquivos e webhook ao vivo"
          right={
            <div className="flex items-center gap-1.5">
              <StatusBadge
                active={status.rodando}
                activeText={`HOOK :${status.porta}`}
                idleText="HOOK OFF"
              />
              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-[11px] font-mono font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer"
                title="Configurar Evolution Go e Webhook"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>CONFIG</span>
              </button>
              <button
                type="button"
                onClick={() => invoke("whatsapp_injetar_teste").catch((e) => setErro(String(e)))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-[11px] font-mono text-slate-600 dark:text-zinc-300 cursor-pointer"
                title="Simular mensagem recebida"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={limparHistorico}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-[11px] font-mono text-slate-500 hover:text-red-600 cursor-pointer"
                title="Limpar histórico local"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          }
        />
      </div>

      {/* Barra de erro operacional */}
      {erro && (
        <div className="px-4 py-1.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 font-mono text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{erro}</span>
          </div>
          <button type="button" onClick={() => setErro(null)} className="cursor-pointer ml-2">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Área Principal 2 Colunas (Lista de Conversas + Chat Ativo) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <ChatSidebar
          chats={chatsFiltrados}
          chatAtivoJid={chatAtivoJid}
          filtro={filtro}
          setFiltro={setFiltro}
          busca={busca}
          setBusca={setBusca}
          buscaRef={buscaRef}
          onSelecionar={selecionarChat}
          onNovaConversa={() => setModalNovoChat(true)}
          onSincronizar={sincronizarGrupos}
          sincronizando={sincronizando}
          temApiConfigurada={temApiConfigurada}
        />

        <ChatConversation
          chat={chatAtivo}
          mensagens={mensagensChatAtivo}
          enviando={enviando}
          temApiConfigurada={temApiConfigurada}
          onEnviarTexto={enviarTexto}
          onEnviarMidiaArquivo={enviarMidiaArquivo}
          onEnviarMidiaColada={enviarMidiaColada}
          onAlternarFixado={alternarFixado}
          onAbrirConfig={() => setConfigOpen(true)}
        />
      </div>

      {/* Modal: Nova Conversa por Número */}
      {modalNovoChat && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalNovoChat(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              criarNovaConversa();
            }}
            className="w-full max-w-sm rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden font-mono"
          >
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] text-xs font-bold">
              NOVA CONVERSA (PESSOA OU GRUPO)
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">
                  Telefone com DDD (ou JID)
                </label>
                <input
                  type="text"
                  autoFocus
                  value={novoTelefone}
                  onChange={(e) => setNovoTelefone(e.target.value)}
                  placeholder="Ex: 11999998888"
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">
                  Nome do Contato (opcional)
                </label>
                <input
                  type="text"
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  placeholder="Ex: Cliente Maria"
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setModalNovoChat(false)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                CANCELAR
              </button>
              <button
                type="submit"
                disabled={!novoTelefone.trim()}
                className="px-3.5 py-1.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-bold cursor-pointer disabled:opacity-40"
              >
                INICIAR CHAT
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Configuração Evolution Go & Webhook */}
      {configOpen && (
        <WhatsappConfigModal
          open={configOpen}
          onClose={() => setConfigOpen(false)}
          config={config}
          status={status}
          onSalvarConfig={salvarConfig}
          onAlternarWebhook={alternarWebhook}
          onSincronizarGrupos={sincronizarGrupos}
          sincronizando={sincronizando}
        />
      )}
    </div>
  );
}
