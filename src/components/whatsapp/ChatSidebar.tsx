import { RefObject } from "react";
import { Pin, Plus, RefreshCw, Search, User, Users, X } from "lucide-react";
import { FiltroChat, ZapChat } from "./types";

interface ChatSidebarProps {
  chats: ZapChat[];
  chatAtivoJid: string | null;
  filtro: FiltroChat;
  setFiltro: (f: FiltroChat) => void;
  busca: string;
  setBusca: (v: string) => void;
  buscaRef: RefObject<HTMLInputElement | null>;
  onSelecionar: (chat: ZapChat) => void;
  onNovaConversa: () => void;
  onSincronizar: () => void;
  sincronizando: boolean;
  temApiConfigurada: boolean;
}

export function ChatSidebar({
  chats,
  chatAtivoJid,
  filtro,
  setFiltro,
  busca,
  setBusca,
  buscaRef,
  onSelecionar,
  onNovaConversa,
  onSincronizar,
  sincronizando,
  temApiConfigurada,
}: ChatSidebarProps) {
  const totalNaoLidas = chats.reduce((acc, c) => acc + c.nao_lidas, 0);

  return (
    <aside className="w-80 shrink-0 border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0e0e11] flex flex-col min-h-0">
      {/* Busca + Ações */}
      <div className="p-2.5 border-b border-slate-200 dark:border-zinc-800 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={buscaRef}
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar conversa (Ctrl+F)"
              className="w-full h-8 pl-8 pr-6 rounded border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-xs font-mono text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onNovaConversa}
            className="h-8 px-2.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 hover:opacity-90 inline-flex items-center gap-1 text-[11px] font-mono font-bold cursor-pointer shrink-0"
            title="Nova conversa por número (Ctrl+N)"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {temApiConfigurada && (
            <button
              type="button"
              disabled={sincronizando}
              onClick={onSincronizar}
              className="h-8 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer shrink-0 disabled:opacity-40"
              title="Sincronizar grupos da instância Evolution Go"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? "animate-spin" : ""}`} />
            </button>
          )}
        </div>

        {/* Filtros */}
        <div className="grid grid-cols-4 gap-1 text-[10px] font-mono">
          {(
            [
              ["todos", "TODOS"],
              ["pessoas", "PESSOAS"],
              ["grupos", "GRUPOS"],
              ["nao_lidas", totalNaoLidas > 0 ? `NOVAS (${totalNaoLidas})` : "NOVAS"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFiltro(id)}
              className={`py-1 rounded border text-center cursor-pointer transition-colors truncate px-1 ${
                filtro === id
                  ? "border-slate-900 dark:border-zinc-100 bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-bold"
                  : "border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/50 text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Conversas */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800/60">
        {chats.length === 0 ? (
          <div className="p-6 text-center font-mono text-xs text-slate-400 dark:text-zinc-500 space-y-2">
            <p>Nenhuma conversa encontrada.</p>
            <p className="text-[10px]">
              Clique em <b>+</b> para iniciar com um número ou sincronize seus grupos.
            </p>
          </div>
        ) : (
          chats.map((chat) => {
            const ativo = chat.jid === chatAtivoJid;
            return (
              <button
                key={chat.jid}
                type="button"
                onClick={() => onSelecionar(chat)}
                className={`w-full px-3 py-2.5 text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                  ativo
                    ? "bg-blue-50/90 dark:bg-blue-950/40 border-l-2 border-l-blue-600"
                    : "hover:bg-slate-50 dark:hover:bg-zinc-900/60"
                }`}
              >
                <div
                  className={`w-8 h-8 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                    chat.eh_grupo
                      ? "border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400"
                      : "border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-zinc-300"
                  }`}
                >
                  {chat.eh_grupo ? <Users className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate">
                      {chat.nome}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-zinc-500 shrink-0">
                      {chat.ultima_hora ? chat.ultima_hora.slice(0, 5) : ""}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {chat.ultima_msg || (chat.eh_grupo ? "Grupo sincronizado" : chat.jid.split("@")[0])}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {chat.fixado && <Pin className="w-3 h-3 text-amber-500" />}
                      {chat.nao_lidas > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-mono text-[10px] font-bold tabular-nums">
                          {chat.nao_lidas}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}

