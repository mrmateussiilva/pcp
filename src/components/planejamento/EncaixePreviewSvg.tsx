import { AlertTriangle } from "lucide-react";
import { ItemCalculado, formatNum } from "./types";

export function EncaixePreviewSvg({
  item,
  margemCm,
}: {
  item: ItemCalculado | null;
  margemCm: number;
}) {
  if (!item) {
    return (
      <div className="h-40 flex items-center justify-center text-xs font-mono text-slate-400 dark:text-zinc-500">
        Selecione um item na tabela para visualizar o encaixe no rolo.
      </div>
    );
  }

  if (item.erro) {
    return (
      <div className="h-40 flex flex-col items-center justify-center gap-1.5 text-xs font-mono text-red-600 dark:text-red-400 px-4 text-center">
        <AlertTriangle className="w-5 h-5" />
        <span>{item.erro}</span>
      </div>
    );
  }

  if (item.modo === "metros") {
    return (
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-zinc-400">
          <span>MODO CORRIDO • {item.tecido_nome}</span>
          <span className="tabular-nums">LARGURA ÚTIL {item.largura_util_cm} cm</span>
        </div>
        <svg viewBox="0 0 360 96" className="w-full h-24 rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950">
          <rect x="12" y="14" width="336" height="68" rx="3" className="fill-blue-500/15 stroke-blue-600 dark:stroke-blue-400" strokeWidth="1.5" />
          <text x="180" y="45" textAnchor="middle" className="fill-slate-800 dark:fill-zinc-200 font-mono text-[11px] font-semibold">
            {item.descricao || item.tecido_nome}
          </text>
          <text x="180" y="63" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px]">
            {formatNum(item.metros_impressao)} m corridos (tecido: {formatNum(item.metros_tecido)} m)
          </text>
        </svg>
      </div>
    );
  }

  const svgW = 360;
  const padX = 14;
  const rollW = svgW - padX * 2;
  const scale = item.largura_util_cm > 0 ? rollW / item.largura_util_cm : 1;
  const pieceW = item.lado_transversal_cm * scale;
  const gapPx = margemCm * scale;
  const pieceH = Math.max(26, Math.min(54, item.lado_longitudinal_cm * scale * 0.55));
  const rowsToShow = Math.min(2, Math.max(1, item.linhas));
  const svgH = 26 + rowsToShow * (pieceH + 6) + 18;
  const usedW = item.pecas_por_linha * pieceW + Math.max(0, item.pecas_por_linha - 1) * gapPx;
  const sobraW = Math.max(0, rollW - usedW);

  return (
    <div className="p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-zinc-400">
        <span>
          {item.pecas_por_linha} pç/linha × {item.linhas} linhas {item.girado ? "(90°)" : "(normal)"}
        </span>
        <span className="tabular-nums">
          Aproveit.: <strong className="text-slate-900 dark:text-zinc-100">{formatNum(item.aproveitamento_pct, 1)}%</strong> • Sobra: {formatNum(item.sobra_lateral_cm, 1)} cm
        </span>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950"
      >
        {/* Régua da largura útil */}
        <line x1={padX} y1="12" x2={padX + rollW} y2="12" className="stroke-slate-400 dark:stroke-zinc-600" strokeWidth="1" />
        <text x={svgW / 2} y="10" textAnchor="middle" className="fill-slate-500 dark:fill-zinc-400 font-mono text-[9px]">
          Largura útil: {item.largura_util_cm} cm (margem {margemCm} cm)
        </text>

        {/* Área do rolo */}
        <rect
          x={padX}
          y="18"
          width={rollW}
          height={rowsToShow * (pieceH + 6) + 4}
          className="fill-white dark:fill-zinc-900 stroke-slate-300 dark:stroke-zinc-700"
          strokeWidth="1"
        />

        {/* Sobra lateral */}
        {sobraW > 2 && (
          <rect
            x={padX + usedW}
            y="18"
            width={sobraW}
            height={rowsToShow * (pieceH + 6) + 4}
            className="fill-amber-500/10"
          />
        )}

        {/* Peças encaixadas */}
        {Array.from({ length: rowsToShow }).map((_, rowIdx) => {
          const y = 21 + rowIdx * (pieceH + 6);
          return Array.from({ length: item.pecas_por_linha }).map((__, colIdx) => {
            const x = padX + colIdx * (pieceW + gapPx);
            return (
              <g key={`${rowIdx}-${colIdx}`}>
                <rect
                  x={x}
                  y={y}
                  width={Math.max(4, pieceW)}
                  height={pieceH}
                  rx="2"
                  className="fill-blue-500/20 stroke-blue-600 dark:stroke-blue-400"
                  strokeWidth="1.2"
                />
                {pieceW >= 42 && (
                  <text
                    x={x + pieceW / 2}
                    y={y + pieceH / 2 + 3}
                    textAnchor="middle"
                    className="fill-blue-900 dark:fill-blue-200 font-mono text-[9px] font-semibold"
                  >
                    {item.lado_transversal_cm}×{item.lado_longitudinal_cm}
                  </text>
                )}
              </g>
            );
          });
        })}

        {item.linhas > rowsToShow && (
          <text
            x={svgW / 2}
            y={svgH - 4}
            textAnchor="middle"
            className="fill-slate-400 dark:fill-zinc-500 font-mono text-[9px]"
          >
            … +{item.linhas - rowsToShow} linhas ({formatNum(item.metros_impressao)} m no total)
          </text>
        )}
      </svg>
    </div>
  );
}

