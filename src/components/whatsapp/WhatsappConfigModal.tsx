import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RefreshCw,
  Settings,
  Square,
  X,
  XCircle,
} from "lucide-react";
import { ConexaoInfo, WhatsappConfig, ZapStatus } from "./types";

interface WhatsappConfigModalProps {
  open: boolean;
  onClose: () => void;
  config: WhatsappConfig;
  status: ZapStatus;
  onSalvarConfig: (cfg: WhatsappConfig) => Promise<void>;
  onAlternarWebhook: (cfg: WhatsappConfig) => Promise<void>;
  onSincronizarGrupos: () => Promise<void>;
  sincronizando: boolean;
}

export function WhatsappConfigModal({
  open,
  onClose,
  config,
  status,
  onSalvarConfig,
  onAlternarWebhook,
  onSincronizarGrupos,
  sincronizando,
}: WhatsappConfigModalProps) {
  const [draft, setDraft] = useState<WhatsappConfig>(config);
  const [mostrarChave, setMostrarChave] = useState(false);
  const [copiadoUrl, setCopiadoUrl] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [testeRes, setTesteRes] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!open) return null;

  const salvar = async () => {
    setSalvando(true);
    try {
      await onSalvarConfig(draft);
      setTesteRes({ ok: true, msg: "Configurações salvas em config.json." });
    } catch (e) {
      setTesteRes({ ok: false, msg: String(e) });
    } finally {
      setSalvando(false);
    }
  };

  const testarApi = async () => {
    setTestando(true);
    setTesteRes(null);
    try {
      await onSalvarConfig(draft);
      const res = await invoke<ConexaoInfo>("whatsapp_testar_api", {
        apiUrl: draft.api_url,
        apiKey: draft.api_key || draft.token,
        instancia: draft.instancia,
      });
      setTesteRes({ ok: res.conectado, msg: `${res.estado.toUpperCase()} — ${res.detalhe}` });
    } catch (e) {
      setTesteRes({ ok: false, msg: String(e) });
    } finally {
      setTestando(false);
    }
  };

  const copiarUrl = async () => {
    if (!status.link_webhook) return;
    await navigator.clipboard.writeText(status.link_webhook);
    setCopiadoUrl(true);
    window.setTimeout(() => setCopiadoUrl(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex items-center justify-between">
          <div className="flex items-center gap-2 font-mono text-xs font-bold text-slate-900 dark:text-zinc-100">
            <Settings className="w-4 h-4 text-slate-600 dark:text-zinc-400" />
            <span>CONFIGURAÇÃO EVOLUTION GO // WHATSAPP</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 font-mono text-xs">
          {/* Bloco 1: Envio (Evolution Go REST API) */}
          <div className="space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              1. API DE ENVIO (EVOLUTION GO)
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-1 uppercase">URL Base da API</label>
              <input
                type="text"
                value={draft.api_url}
                onChange={(e) => setDraft({ ...draft, api_url: e.target.value })}
                placeholder="http://192.168.0.10:8080"
                className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">API Key / Token da Instância</label>
                <div className="relative">
                  <input
                    type={mostrarChave ? "text" : "password"}
                    value={draft.api_key}
                    onChange={(e) => setDraft({ ...draft, api_key: e.target.value })}
                    placeholder="Token Evolution Go"
                    className="w-full h-8 pl-2.5 pr-8 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarChave((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    {mostrarChave ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">Instância (opcional no Go)</label>
                <input
                  type="text"
                  value={draft.instancia}
                  onChange={(e) => setDraft({ ...draft, instancia: e.target.value })}
                  placeholder="pcp-producao"
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={testando || !draft.api_url.trim()}
                onClick={testarApi}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {testando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                <span>TESTAR CONEXÃO</span>
              </button>
              <button
                type="button"
                disabled={sincronizando || !draft.api_url.trim()}
                onClick={async () => {
                  await onSalvarConfig(draft);
                  await onSincronizarGrupos();
                }}
                className="px-3 py-1.5 rounded border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? "animate-spin" : ""}`} />
                <span>SINCRONIZAR GRUPOS</span>
              </button>
            </div>
          </div>

          <hr className="border-slate-200 dark:border-zinc-800" />

          {/* Bloco 2: Recebimento (Webhook local Axum) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                2. WEBHOOK LOCAL DE RECEBIMENTO
              </span>
              <button
                type="button"
                onClick={() => onAlternarWebhook(draft)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  status.rodando
                    ? "bg-red-600 hover:bg-red-500 text-white"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white"
                }`}
              >
                {status.rodando ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{status.rodando ? "PARAR WEBHOOK" : "LIGAR WEBHOOK"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">Porta Local</label>
                <input
                  type="number"
                  value={draft.porta}
                  onChange={(e) => setDraft({ ...draft, porta: Number(e.target.value) || 5050 })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 mb-1 uppercase">Token Validação Webhook (opcional)</label>
                <input
                  type={mostrarChave ? "text" : "password"}
                  value={draft.token}
                  onChange={(e) => setDraft({ ...draft, token: e.target.value })}
                  placeholder="Deixe vazio para aceitar sem validação"
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={draft.auto_iniciar}
                onChange={(e) => setDraft({ ...draft, auto_iniciar: e.target.checked })}
                className="accent-emerald-600"
              />
              <span>Auto-iniciar webhook ao abrir o PCP Central</span>
            </label>

            {status.rodando && status.link_webhook && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 text-[11px]">
                <span className="truncate text-emerald-800 dark:text-emerald-300 font-semibold">
                  {status.link_webhook}
                </span>
                <button
                  type="button"
                  onClick={copiarUrl}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 cursor-pointer shrink-0"
                >
                  {copiadoUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiadoUrl ? "COPIADO" : "COPIAR URL"}</span>
                </button>
              </div>
            )}
          </div>

          {testeRes && (
            <div
              className={`px-3 py-2 rounded border flex items-start gap-2 text-[11px] ${
                testeRes.ok
                  ? "border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                  : "border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"
              }`}
            >
              {testeRes.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
              <span className="break-words">{testeRes.msg}</span>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0c0c0e] flex justify-end gap-2 font-mono text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            FECHAR
          </button>
          <button
            type="button"
            disabled={salvando}
            onClick={salvar}
            className="px-4 py-1.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-bold cursor-pointer disabled:opacity-40"
          >
            {salvando ? "SALVANDO..." : "SALVAR"}
          </button>
        </div>
      </div>
    </div>
  );
}

