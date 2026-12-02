export interface WhatsappConfig {
  porta: number;
  token: string;
  auto_iniciar: boolean;
  api_url: string;
  api_key: string;
  instancia: string;
}

export interface ZapStatus {
  rodando: boolean;
  porta: number;
  link_webhook: string;
  total_mensagens: number;
  total_grupos: number;
  total_chats: number;
  total_nao_lidas: number;
  ultima_mensagem_hora?: string | null;
}

export interface ZapChat {
  jid: string;
  nome: string;
  eh_grupo: boolean;
  ultima_msg: string;
  ultima_hora: string;
  ultima_ts: number;
  nao_lidas: number;
  fixado: boolean;
}

export interface ZapMensagem {
  id: string;
  chat_jid: string;
  hora: string;
  timestamp_ms: number;
  grupo: string;
  autor: string;
  texto: string;
  tipo_midia: string;
  from_me: boolean;
  eh_grupo: boolean;
  status: string;
  reply_to_id?: string | null;
  reply_preview?: string | null;
}

export interface ConexaoInfo {
  conectado: boolean;
  estado: string;
  detalhe: string;
}

export type FiltroChat = "todos" | "pessoas" | "grupos" | "nao_lidas";

export const MENSAGENS_RAPIDAS = [
  "Recebido! Já estamos conferindo a arte.",
  "Arte aprovada, seguindo para impressão.",
  "Pedido finalizado e pronto para retirada!",
  "Pode confirmar as medidas (L × A) por favor?",
];

const CORES_AUTOR = [
  "text-blue-700 dark:text-blue-400",
  "text-emerald-700 dark:text-emerald-400",
  "text-amber-700 dark:text-amber-400",
  "text-violet-700 dark:text-violet-400",
  "text-rose-700 dark:text-rose-400",
  "text-cyan-700 dark:text-cyan-400",
];

export function corAutor(nome: string): string {
  let hash = 0;
  for (let i = 0; i < nome.length; i++) {
    hash = (hash * 31 + nome.charCodeAt(i)) | 0;
  }
  return CORES_AUTOR[Math.abs(hash) % CORES_AUTOR.length];
}

