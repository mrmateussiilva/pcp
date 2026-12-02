import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Loader2, MessageSquare, Search, Send, User, Users, X } from "lucide-react";
import { ExplorerItem } from "./types";
import { ZapChat } from "../whatsapp/types";

interface SendWhatsappModalProps {
  item: ExplorerItem | null;
  onClose: () => void;
  onSucesso: (nomeChat: string) => void;
  onErro: (msg: string) => void;
}

export function SendWhatsappModal({
  item,
  onClose,
  onSucesso,
  onErro,
}: SendWhatsappModalProps) {
  const [chats, setChats] = useState<ZapChat[]>([]);
  const [busca, setBusca] = useState("");
  const [destinoJid, setDestinoJid] = useState("");
  const [destinoNome, setDestinoNome] = useState("");
  const [telefoneManual, setTelefoneManual] = useState("");
  const [legenda, setLegenda] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!item) return;
    setBusca("");
    setDestinoJid("");
    setDestinoNome("");
    setTelefoneManual("");
    setLegenda("");
    invoke<ZapChat[]>("whatsapp_listar_chats")
      .then(setChats)
      .catch(() => setChats([]));
  }, [item]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) => c.nome.toLowerCase().includes(q) || c.jid.toLowerCase().includes(q)
    );
  }, [chats, busca]);

  if (!item) return null;

  const enviar = async () => {
    if (enviando) return;
    setEnviando(true);
    try {
      let jidFinal = destinoJid;
      let nomeFinal = destinoNome;

      if (!jidFinal && telefoneManual.trim()) {
        const criado = await invoke<ZapChat>("whatsapp_iniciar_conversa", {
          telefoneOuJid: telefoneManual.trim(),
          nome: null,
        });
        jidFinal = criado.jid;
        nomeFinal = criado.nome;
      }

      if (!jidFinal) {
        onErro("Selecione uma conversa ou informe um número com DDD.");
        setEnviando(false);
        return;
      }

      await invoke("whatsapp_enviar_midia", {
        chatJid: jidFinal,
        nomeChat: nomeFinal || null,
        fonte: item.caminho,
        nomeArquivo: item.nome,
        legenda: legenda.trim() || null,
      });
      onSucesso(nomeFinal || jidFinal);
      onClose();
    } catch (e) {
      onErro(String(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !enviando) onClose();
      }}
    >
      <div className="w-full max-w-md rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] font-mono">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-zinc-100">
            <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>ENVIAR ARQUIVO NO WHATSAPP</span>
          </div>
          <button
            type="button"
            disabled={enviando}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto">
          <div className="px-2.5 py-2 rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 truncate text-[11px] text-slate-700 dark:text-zinc-300">
            <span className="text-slate-400 mr-1.5">ARQUIVO:</span>
            <b className="text-slate-900 dark:text-zinc-100">{item.nome}</b>
          </div>

          {/* Busca nas conversas */}
          <div className="space-y-1.5">
            <label className="block text-[10px] text-slate-500 uppercase">
              Escolher conversa ou grupo
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Filtrar conversas..."
                className="w-full h-8 pl-8 pr-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
              />
            </div>

            <div className="max-h-40 overflow-y-auto rounded border border-slate-200 dark:border-zinc-800 divide-y divide-slate-100 dark:divide-zinc-800/60">
              {filtrados.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-slate-400">
                  Nenhuma conversa na lista — informe um telefone abaixo.
                </div>
              ) : (
                filtrados.map((c) => {
                  const sel = destinoJid === c.jid;
                  return (
                    <button
                      key={c.jid}
                      type="button"
                      onClick={() => {
                        setDestinoJid(c.jid);
                        setDestinoNome(c.nome);
                        setTelefoneManual("");
                      }}
                      className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2 cursor-pointer transition-colors ${
                        sel
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold"
                          : "hover:bg-slate-50 dark:hover:bg-zinc-900 text-slate-700 dark:text-zinc-300"
                      }`}
                    >
                      {c.eh_grupo ? (
                        <Users className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate flex-1">{c.nome}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Ou número manual */}
          <div>
            <label className="block text-[10px] text-slate-500 mb-1 uppercase">
              Ou digite um número com DDD
            </label>
            <input
              type="text"
              value={telefoneManual}
              onChange={(e) => {
                setTelefoneManual(e.target.value);
                if (e.target.value.trim()) {
                  setDestinoJid("");
                  setDestinoNome("");
                }
              }}
              placeholder="Ex: 11999998888"
              className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
            />
          </div>

          {/* Legenda */}
          <div>
            <label className="block text-[10px] text-slate-500 mb-1 uppercase">
              Legenda (opcional)
            </label>
            <input
              type="text"
              value={legenda}
              onChange={(e) => setLegenda(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  enviar();
                }
              }}
              placeholder="Ex: Arte conferida, pode aprovar?"
              className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={enviando}
            onClick={onClose}
            className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            CANCELAR
          </button>
          <button
            type="button"
            disabled={enviando || (!destinoJid && !telefoneManual.trim())}
            onClick={enviar}
            className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{enviando ? "ENVIANDO..." : "ENVIAR"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

