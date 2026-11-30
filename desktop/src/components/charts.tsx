import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { classes, classColors, classNames } from "./ui";
import { num, rub, sorted } from "../lib/finance";
import type { Operation } from "../types";
import Decimal from "decimal.js";
export function ValueChart({ compact = false }: { compact?: boolean }) {
  const values = [
    20, 20, 19, 23, 31, 36, 38, 41, 46, 47, 46, 51, 63, 67, 68, 71, 78, 82, 83,
    85, 88, 94,
  ];
  return (
    <div
      className={`value-chart ${compact ? "compact" : ""}`}
      role="img"
      aria-label="Демонстрационный график роста стоимости"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={values.map((v, i) => ({ v, i }))}
          margin={{ top: 15, right: 4, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="lineGradient">
              <stop stopColor="#7437f5" />
              <stop offset="1" stopColor="#29c7e6" />
            </linearGradient>
            <linearGradient id="fillGradient" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#7948ef" stopOpacity={0.5} />
              <stop offset="1" stopColor="#7948ef" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            dataKey="v"
            type="monotone"
            stroke="url(#lineGradient)"
            fill="url(#fillGradient)"
            strokeWidth={3}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Structure({
  values,
  total,
}: {
  values: Record<string, Decimal>;
  total: Decimal;
}) {
  const data = classes
    .filter((k) => values[k].gt(0))
    .map((k) => ({
      name: classNames[k],
      value: values[k].toNumber(),
      color: classColors[k],
    }));
  return (
    <div className="structure">
      <div className="donut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              innerRadius={40}
              outerRadius={56}
              dataKey="value"
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-label">
          <small>структура</small>
          <strong>{total.gt(0) ? "100 %" : "—"}</strong>
        </div>
      </div>
      <div className="structure-legend">
        {data.map((d) => (
          <div className="definition" key={d.name}>
            <span>{d.name}</span>
            <b>
              {total.isZero()
                ? "—"
                : num(new Decimal(d.value).div(total).times(100)) + " %"}
            </b>
          </div>
        ))}
      </div>
    </div>
  );
}
export function FlowChart({ operations }: { operations: Operation[] }) {
  const months = new Map<
    string,
    { name: string; deposit: number; buy: number; payout: number }
  >();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    months.set(d.toISOString().slice(0, 7), {
      name: d.toLocaleDateString("ru-RU", { month: "short" }),
      deposit: 0,
      buy: 0,
      payout: 0,
    });
  }
  for (const op of sorted(operations)) {
    const row = months.get(op.occurred_at.slice(0, 7));
    if (!row) continue;
    const amount = Number(op.amount_rub ?? 0);
    if (op.type === "DEPOSIT") row.deposit += amount;
    if (op.type === "BUY")
      row.buy += Number(op.quantity) * Number(op.price_rub);
    if (["COUPON", "DIVIDEND"].includes(op.type)) row.payout += amount;
  }
  return (
    <div className="flow-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...months.values()]}
          margin={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
          />
          <Tooltip
            formatter={(v) => rub(Number(v))}
            contentStyle={{
              background: "var(--bg)",
              borderRadius: 12,
              border: "1px solid var(--control-border)",
            }}
          />
          <Bar
            name="Пополнения"
            dataKey="deposit"
            fill="#9055ff"
            radius={6}
            maxBarSize={12}
            isAnimationActive={false}
          />
          <Bar
            name="Покупки"
            dataKey="buy"
            fill="#4d78ff"
            radius={6}
            maxBarSize={12}
            isAnimationActive={false}
          />
          <Bar
            name="Выплаты"
            dataKey="payout"
            fill="#dc8b00"
            radius={6}
            maxBarSize={12}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
export function SecurityChart({
  candles,
  average,
}: {
  candles: { time: string; close: number }[];
  average?: number;
}) {
  return (
    <div className="security-chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={candles}
          margin={{ right: 12, top: 10, bottom: 0, left: 0 }}
        >
          <defs>
            <linearGradient id="securityFill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#7b4aff" stopOpacity={0.4} />
              <stop offset="1" stopColor="#7b4aff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--control-border)" />
          <XAxis dataKey="time" hide />
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip formatter={(v) => rub(Number(v), 2)} />
          {average !== undefined && (
            <ReferenceLine
              y={average}
              stroke="#dc8b00"
              strokeDasharray="6 6"
              ifOverflow="extendDomain"
            />
          )}
          <Area
            type="monotone"
            dataKey="close"
            stroke="#7450f4"
            fill="url(#securityFill)"
            strokeWidth={3}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
