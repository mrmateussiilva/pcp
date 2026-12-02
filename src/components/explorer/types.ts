export interface ExplorerConfig {
  favoritos: string[];
  modo_visao: "lista" | "grade";
  mostrar_ocultos: boolean;
  mostrar_preview: boolean;
  ultima_pasta?: string | null;
}

export interface ExplorerRaiz {
  nome: string;
  caminho: string;
  grupo: "pcp" | "usuario" | "unidade" | string;
  icone: string;
  existe: boolean;
}

export interface BreadcrumbItem {
  nome: string;
  caminho: string;
}

export interface ExplorerItem {
  nome: string;
  caminho: string;
  eh_pasta: boolean;
  extensao: string;
  tamanho_bytes: number;
  modificado_ms: number;
  modificado_fmt: string;
  oculto: boolean;
}

export interface ExplorerListagem {
  caminho: string;
  pai: string | null;
  breadcrumbs: BreadcrumbItem[];
  itens: ExplorerItem[];
  total_pastas: number;
  total_arquivos: number;
  tamanho_total: number;
}

export interface ExplorerTab {
  id: string;
  titulo: string;
  caminho: string;
  historico: string[];
  histIdx: number;
  busca: string;
  listagem: ExplorerListagem | null;
}

export interface OperacaoResultado {
  ok: number;
  falhas: string[];
}

export interface ImagemPreviewInfo {
  largura_px: number;
  altura_px: number;
  dpi_x: number;
  dpi_y: number;
  largura_cm: number;
  altura_cm: number;
  modo_cor: string;
  tem_icc: boolean;
  miniatura_data_url: string | null;
}

export interface CortadorSimItem {
  arquivo: string;
  largura_cm: number;
  altura_cm: number;
  dpi: number;
  n_placas: number;
  placas_cm: number[];
  cidade: string | null;
  erro: string | null;
}

export interface CortadorSimulacao {
  total_paineis: number;
  total_placas: number;
  itens: CortadorSimItem[];
}

export interface NovoArquivoEvento {
  caminho: string;
  nome: string;
  pasta: string;
  extensao: string;
  tamanho_bytes: number;
}

export interface SimilaridadeResultado {
  caminho: string;
  score: number;
}

export type SortKey = "nome" | "modificado" | "tipo" | "tamanho";
export type SortDir = "asc" | "desc";

export const CUTTABLE_EXTS = new Set(["tif", "tiff", "png", "jpg", "jpeg"]);
export const RE_PLACA = / - P(\d+)\.[^.]+$/i;

export const IMAGE_EXTS = new Set(["tif", "tiff", "jpg", "jpeg", "png", "webp", "bmp", "gif"]);
export const DOC_EXTS = new Set(["pdf", "doc", "docx", "txt", "md", "rtf", "log"]);
export const SHEET_EXTS = new Set(["csv", "tsv", "xls", "xlsx"]);
export const CODE_EXTS = new Set(["json", "xml", "html", "htm", "css", "js", "ts", "tsx", "rs", "py", "yml", "yaml"]);
export const ARCHIVE_EXTS = new Set(["zip", "rar", "7z", "tar", "gz"]);

export function extrairTagPlaca(nome: string): string | null {
  const m = nome.match(RE_PLACA);
  return m ? `P${m[1]}` : null;
}

export function ehCortavel(item: ExplorerItem): boolean {
  return !item.eh_pasta && CUTTABLE_EXTS.has(item.extensao) && !RE_PLACA.test(item.nome);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function tipoLabel(item: ExplorerItem): string {
  if (item.eh_pasta) return "Pasta de arquivos";
  if (!item.extensao) return "Arquivo";
  if (item.extensao === "tif" || item.extensao === "tiff") return "Imagem TIFF";
  if (item.extensao === "jpg" || item.extensao === "jpeg") return "Imagem JPEG";
  if (item.extensao === "png") return "Imagem PNG";
  if (item.extensao === "pdf") return "Documento PDF";
  return `Arquivo ${item.extensao.toUpperCase()}`;
}

export function tocarBeepNovoArquivo() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.29);
  } catch {}
}

export function nomeDaPasta(caminho: string): string {
  const limpo = caminho.replace(/[\\/]+$/, "");
  if (!limpo) return caminho;
  const partes = limpo.split(/[\\/]/);
  return partes[partes.length - 1] || caminho;
}

