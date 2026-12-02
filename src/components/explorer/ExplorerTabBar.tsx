import { Folder, Plus, X } from "lucide-react";
import { ExplorerTab } from "./types";

interface ExplorerTabBarProps {
  abas: ExplorerTab[];
  abaAtivaId: string;
  onSelecionar: (id: string) => void;
  onFechar: (id: string) => void;
  onNovaAba: () => void;
}

export function ExplorerTabBar({
  abas,
  abaAtivaId,
  onSelecionar,
  onFechar,
  onNovaAba,
}: ExplorerTabBarProps) {
  if (abas.length === 0) return null;

  return (
    <div className="mt-2 flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-zinc-800 pb-1">
      {abas.map((tab, idx) => {
        const ativa = tab.id === abaAtivaId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={ativa}
            onClick={() => onSelecionar(tab.id)}
            onAuxClick={(e) => {
              if (e.button === 1 && abas.length > 1) {
                e.preventDefault();
                onFechar(tab.id);
              }
            }}
            title={`${tab.caminho || tab.titulo}${idx < 9 ? ` (Alt+${idx + 1})` : ""} • Clique do meio para fechar`}
            className={`group flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-t border text-[11px] font-mono max-w-[200px] min-w-[110px] shrink-0 cursor-pointer transition-colors select-none ${
              ativa
                ? "border-slate-300 dark:border-zinc-700 border-b-white dark:border-b-[#0e0e11] bg-slate-100 dark:bg-zinc-800/90 text-slate-900 dark:text-zinc-100 font-semibold"
                : "border-transparent bg-slate-50/70 dark:bg-zinc-900/50 text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800/60 hover:text-slate-800 dark:hover:text-zinc-200"
            }`}
          >
            <Folder
              className={`w-3.5 h-3.5 shrink-0 ${
                ativa ? "text-amber-500 fill-amber-500/20" : "text-slate-400 dark:text-zinc-500"
              }`}
            />
            <span className="truncate flex-1">{tab.titulo || "Nova aba"}</span>
            {idx < 9 && (
              <span className="text-[9px] text-slate-400 dark:text-zinc-600 hidden sm:inline shrink-0">
                {idx + 1}
              </span>
            )}
            {abas.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFechar(tab.id);
                }}
                className="p-0.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-200/80 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
                title="Fechar aba (Ctrl+W)"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}

      <button
        type="button"
        onClick={onNovaAba}
        className="p-1.5 rounded border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer shrink-0 transition-colors"
        title="Nova aba na pasta atual (Ctrl+T)"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

