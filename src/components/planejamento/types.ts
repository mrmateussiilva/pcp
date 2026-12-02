// ============================================================================
// Tipos espelhando src-tauri/src/core/planejamento.rs e utilitários
// ============================================================================

export interface ModoVelocidade {
  id: string;
  nome: string;
  metros_hora: number;
}

export interface Impressora {
  id: string;
  nome: string;
  letra: string;
  largura_max_cm: number;
  modos: ModoVelocidade[];
  ativa: boolean;
}

export interface Tecido {
  id: string;
  nome: string;
  largura_util_cm: number;
  metros_por_rolo: number;
  encolhimento_pct: number;
  velocidade_calandra_m_min: number;
  observacao: string;
}

export interface PlanejamentoCadastros {
  impressoras: Impressora[];
  tecidos: Tecido[];
}

export type ModoItem = "pecas" | "metros";

export interface ItemPlano {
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

export interface PlanoProducao {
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

export interface ItemCalculado {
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

export interface ResumoTecido {
  tecido_id: string;
  tecido_nome: string;
  largura_util_cm: number;
  metros_impressao: number;
  metros_tecido: number;
  metros_por_rolo: number;
  rolos_necessarios: number;
  tempo_calandra_min: number;
}

export interface ResultadoPlano {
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

export interface EnvioCalandragemResultado {
  lote: string;
  bloco: string;
  enviado_notepad: boolean;
  aviso: string | null;
}

export type AbaAtiva = "plano" | "impressoras" | "tecidos";

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function formatMin(min: number): string {
  if (!isFinite(min) || min <= 0) return "0min";
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}min`;
  return `${h}h${m.toString().padStart(2, "0")}`;
}

export function formatNum(v: number, casas = 2): string {
  return v.toFixed(casas).replace(".", ",");
}

export function hojeFormatado(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `Plano ${dd}/${mm}/${yyyy}`;
}

export function criarPlanoVazio(cad: PlanejamentoCadastros): PlanoProducao {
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

