import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  Paperclip,
  Pin,
  PinOff,
  Reply,
  Send,
  User,
  Users,
  X,
  Zap,
} from "lucide-react";
import { MENSAGENS_RAPIDAS, ZapChat, ZapMensagem, corAutor } from "./types";

interface ChatConversationProps {
  chat: ZapChat | null;
  mensagens: ZapMensagem[];
  enviando: boolean;
  temApiConfigurada: boolean;
  onEnviarTexto: (texto: string, replyTo: ZapMensagem | null) => Promise<void>;
  onEnviarMidiaArquivo: (legenda: string) => Promise<void>;
  onEnviarMidiaColada: (dataUrl: string, legenda: string) => Promise<void>;
  onAlternarFixado: (jid: string) => void;
  onAbrirConfig: () => void;
}

export function ChatConversation({
  chat,
  mensagens,
  enviando,
  temApiConfigurada,
  onEnviarTexto,
  onEnviarMidiaArquivo,
  onEnviarMidiaColada,
  onAlternarFixado,
  onAbrirConfig,
}: ChatConversationProps) {
  const [texto, setTexto] = useState("");
  const [replyTo, setReplyTo] = useState<ZapMensagem | null>(null);
  const [pastePreview, setPastePreview] = useState<string | null>(null);
  const [mostrarRapidas, setMostrarRapidas] = useState(false);
  const [copiadaId, setCopiadaId] = useState<string | null>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Rola para o fim quando troca de chat ou chega mensagem
  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [chat?.jid, mensagens.length]);

  // Limpa reply/anexo colado ao trocar de conversa
  useEffect(() => {
    setReplyTo(null);
    setPastePreview(null);
  }, [chat?.jid]);

  const dispararEnvio = async () => {
    if (!chat || enviando) return;
    if (pastePreview) {
      const img = pastePreview;
      const leg = texto;
      setPastePreview(null);
      setTexto("");
      await onEnviarMidiaColada(img, leg);
      inputRef.current?.focus();
      return;
    }
    const limpo = texto.trim();
    if (!limpo) return;
    const rep = replyTo;
    setTexto("");
    setReplyTo(null);
    await onEnviarTexto(limpo, rep);
    inputRef.current?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === "string") {
            setPastePreview(ev.target.result);
          }
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  if (!chat) {
    return (
      <section className="flex-1 flex flex-col items-center justify-center bg-[#f4f5f8] dark:bg-[#09090b] p-6 text-center">
        <div className="w-12 h-12 rounded border border-slate-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-slate-400 dark:text-zinc-500 mb-3">
          <MessageSquare className="w-6 h-6" />
        </div>
        <div className="text-sm font-bold text-slate-800 dark:text-zinc-200">
          Selecione uma conversa ou inicie um novo chat
        </div>
        <p className="text-xs font-mono text-slate-500 dark:text-zinc-400 mt-1 max-w-md">
          Converse com clientes e grupos direto do PCP Central, envie fotos/prints com Ctrl+V e documentos sem sair da estação.
        </p>
        {!temApiConfigurada && (
          <button
            type="button"
            onClick={onAbrirConfig}
            className="mt-4 px-3.5 py-1.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-mono text-xs font-bold cursor-pointer"
          >
            CONFIGURAR EVOLUTION GO
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-[#f4f5f8] dark:bg-[#09090b] overflow-hidden">
      {/* Cabeçalho do Chat Ativo */}
      <div className="px-4 py-2.5 bg-white dark:bg-[#0e0e11] border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded border flex items-center justify-center shrink-0 ${
              chat.eh_grupo
                ? "border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400"
                : "border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-zinc-300"
            }`}
          >
            {chat.eh_grupo ? <Users className="w-4 h-4" /> : <User className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate">
                {chat.nome}
              </span>
              <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 rounded border border-slate-200 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 uppercase shrink-0">
                {chat.eh_grupo ? "GRUPO" : "PRIVADO"}
              </span>
            </div>
            <div className="font-mono text-[10px] text-slate-400 dark:text-zinc-500 truncate">
              {chat.jid}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAlternarFixado(chat.jid)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-mono cursor-pointer transition-colors ${
            chat.fixado
              ? "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400"
              : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
          }`}
          title={chat.fixado ? "Desafixar conversa" : "Fixar conversa no topo"}
        >
          {chat.fixado ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          <span>{chat.fixado ? "FIXADA" : "FIXAR"}</span>
        </button>
      </div>

      {/* Aviso se API de envio ainda não foi configurada */}
      {!temApiConfigurada && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/60 flex items-center justify-between text-[11px] font-mono text-amber-800 dark:text-amber-300 shrink-0">
          <span>Configure a URL e API Key do Evolution Go para habilitar o envio de mensagens.</span>
          <button
            type="button"
            onClick={onAbrirConfig}
            className="underline font-bold cursor-pointer ml-2 shrink-0"
          >
            CONFIGURAR AGORA
          </button>
        </div>
      )}

      {/* Área de Mensagens */}
      <div ref={feedRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {mensagens.length === 0 ? (
          <div className="h-full flex items-center justify-center font-mono text-xs text-slate-400 dark:text-zinc-500">
            Nenhuma mensagem nesta conversa ainda. Envie a primeira abaixo!
          </div>
        ) : (
          mensagens.map((m) => (
            <div
              key={m.id}
              className={`group flex ${m.from_me ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`relative max-w-[78%] rounded-md border px-3 py-2 text-xs shadow-2xs ${
                  m.from_me
                    ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 border-slate-800 dark:border-zinc-200"
                    : "bg-white dark:bg-[#131318] text-slate-800 dark:text-zinc-100 border-slate-200 dark:border-zinc-800"
                }`}
              >
                {/* Autor (em grupos ou recebidas) */}
                {!m.from_me && m.eh_grupo && (
                  <div className={`text-[10px] font-mono font-bold mb-0.5 ${corAutor(m.autor)}`}>
                    {m.autor}
                  </div>
                )}

                {/* Citação (reply) */}
                {m.reply_preview && (
                  <div
                    className={`mb-1.5 px-2 py-1 rounded-xs border-l-2 text-[11px] font-mono truncate ${
                      m.from_me
                        ? "bg-white/10 dark:bg-black/10 border-amber-400 text-slate-200 dark:text-slate-700"
                        : "bg-slate-100 dark:bg-zinc-900 border-blue-500 text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    {m.reply_preview}
                  </div>
                )}

                {/* Conteúdo */}
                <div className="whitespace-pre-wrap break-words leading-relaxed select-text flex items-start gap-1.5">
                  {m.tipo_midia === "imagem" && <ImageIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-75" />}
                  {m.tipo_midia === "documento" && <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-75" />}
                  {m.tipo_midia === "audio" && <Mic className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-75" />}
                  <span>{m.texto}</span>
                </div>

                {/* Rodapé da bolha */}
                <div
                  className={`mt-1 flex items-center justify-end gap-2 text-[9px] font-mono tabular-nums ${
                    m.from_me ? "text-slate-400 dark:text-slate-600" : "text-slate-400 dark:text-zinc-500"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(m);
                      inputRef.current?.focus();
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    title="Responder esta mensagem"
                  >
                    <Reply className="w-3 h-3" />
                    <span>RESP</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(m.texto);
                      setCopiadaId(m.id);
                      window.setTimeout(() => setCopiadaId(null), 1200);
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    title="Copiar texto"
                  >
                    {copiadaId === m.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                  <span>{m.hora.slice(0, 5)}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Prévia de resposta / imagem colada / templates rápidos */}
      {replyTo && (
        <div className="px-4 py-1.5 bg-blue-50 dark:bg-blue-950/30 border-t border-blue-200 dark:border-blue-900 flex items-center justify-between gap-2 font-mono text-[11px]">
          <div className="truncate text-blue-800 dark:text-blue-300">
            <span className="font-bold">Respondendo a {replyTo.autor}:</span> {replyTo.texto}
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="text-blue-500 hover:text-blue-800 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pastePreview && (
        <div className="px-4 py-2 bg-slate-100 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={pastePreview}
              alt="Print colado"
              className="h-14 w-14 object-cover rounded border border-slate-300 dark:border-zinc-700"
            />
            <div className="font-mono text-[11px] text-slate-600 dark:text-zinc-300">
              <div className="font-bold">Imagem colada pronta para envio</div>
              <div className="text-[10px] text-slate-400">Digite uma legenda opcional e pressione Enter.</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPastePreview(null)}
            className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {mostrarRapidas && (
        <div className="px-3 py-2 bg-slate-50 dark:bg-[#0e0e11] border-t border-slate-200 dark:border-zinc-800 flex flex-wrap gap-1.5">
          {MENSAGENS_RAPIDAS.map((tpl) => (
            <button
              key={tpl}
              type="button"
              onClick={() => {
                setTexto(tpl);
                setMostrarRapidas(false);
                inputRef.current?.focus();
              }}
              className="px-2 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-[11px] font-mono text-slate-700 dark:text-zinc-300 cursor-pointer"
            >
              {tpl}
            </button>
          ))}
        </div>
      )}

      {/* Barra de Composição (Composer) */}
      <div className="p-2.5 bg-white dark:bg-[#0e0e11] border-t border-slate-200 dark:border-zinc-800 flex items-end gap-2 shrink-0">
        <button
          type="button"
          disabled={enviando || !temApiConfigurada}
          onClick={() => onEnviarMidiaArquivo(texto)}
          className="p-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer disabled:opacity-40"
          title="Anexar imagem ou documento (Ctrl+O)"
        >
          <Paperclip className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setMostrarRapidas((v) => !v)}
          className={`p-2 rounded border cursor-pointer transition-colors ${
            mostrarRapidas
              ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-600"
              : "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300"
          }`}
          title="Respostas rápidas de produção"
        >
          <Zap className="w-4 h-4" />
        </button>

        <textarea
          ref={inputRef}
          rows={1}
          value={texto}
          disabled={enviando}
          onChange={(e) => setTexto(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              dispararEnvio();
            } else if (e.key === "Escape") {
              setReplyTo(null);
              setPastePreview(null);
              setMostrarRapidas(false);
            }
          }}
          placeholder={
            pastePreview
              ? "Legenda opcional (Enter para enviar imagem)..."
              : "Digite uma mensagem ou cole um print com Ctrl+V... (Enter envia, Shift+Enter quebra linha)"
          }
          className="flex-1 max-h-32 min-h-[38px] px-3 py-2 rounded border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-none"
        />

        <button
          type="button"
          disabled={enviando || !temApiConfigurada || (!texto.trim() && !pastePreview)}
          onClick={dispararEnvio}
          className="h-[38px] px-3.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
          title="Enviar mensagem (Enter)"
        >
          {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>ENVIAR</span>
        </button>
      </div>
    </section>
  );
}

