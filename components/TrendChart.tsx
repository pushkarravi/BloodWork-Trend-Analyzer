import React from "react";
import { View, Text, StyleSheet, Dimensions } from "react-native";
import Svg, { Path, Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import Colors from "@/constants/colors";

interface DataPoint {
  date: string;
  value: number;
}

export interface OverlaySeries {
  name: string;
  data: DataPoint[];
  referenceMin?: number | null;
  referenceMax?: number | null;
  color?: string;
}

interface TrendChartProps {
  data: DataPoint[];
  referenceMin?: number | null;
  referenceMax?: number | null;
  unit?: string;
  height?: number;
  overlaySeries?: OverlaySeries[];
  tagsByDate?: Record<string, string[]>;
}

const SERIES_COLORS = [Colors.primary, "#1565C0", "#7B1FA2"];

function normalizeSeries(
  series: OverlaySeries[],
): { name: string; normalizedData: { date: string; pct: number }[]; color: string }[] {
  return series.map((s, idx) => {
    const vals = s.data.map((d) => d.value);
    const refMin = s.referenceMin ?? null;
    const refMax = s.referenceMax ?? null;

    let lo: number;
    let hi: number;

    if (refMin != null && refMax != null && refMax !== refMin) {
      lo = refMin;
      hi = refMax;
    } else if (refMax != null && refMax !== 0) {
      lo = 0;
      hi = refMax;
    } else {
      lo = Math.min(...vals);
      hi = Math.max(...vals);
      if (lo === hi) { lo -= 1; hi += 1; }
    }

    return {
      name: s.name,
      color: s.color ?? SERIES_COLORS[idx % SERIES_COLORS.length],
      normalizedData: s.data.map((d) => ({
        date: d.date,
        pct: ((d.value - lo) / (hi - lo)) * 100,
      })),
    };
  });
}

export function TrendChart({
  data,
  referenceMin,
  referenceMax,
  unit = "",
  height = 200,
  overlaySeries,
  tagsByDate = {},
}: TrendChartProps) {
  const isOverlay = overlaySeries && overlaySeries.length >= 2;

  if (!isOverlay && data.length === 0) {
    return (
      <View style={[styles.container, { height }]}>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No data to display yet</Text>
        </View>
      </View>
    );
  }

  const screenWidth = Dimensions.get("window").width - 48;
  const paddingLeft = 48;
  const paddingRight = 16;
  const paddingTop = 20;
  const paddingBottom = 36;
  const chartWidth = screenWidth - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  if (isOverlay) {
    const normalized = normalizeSeries(overlaySeries!);
    const allDates = Array.from(
      new Set(overlaySeries!.flatMap((s) => s.data.map((d) => d.date)))
    ).sort();
    const numDates = allDates.length;

    const allPcts = normalized.flatMap((s) => s.normalizedData.map((d) => d.pct));
    const rawMin = Math.min(...allPcts);
    const rawMax = Math.max(...allPcts);
    const viewMin = Math.min(rawMin - 15, -10);
    const viewMax = Math.max(rawMax + 15, 110);
    const viewRange = viewMax - viewMin;

    const xForDate = (date: string) => {
      const idx = allDates.indexOf(date);
      if (idx < 0) return paddingLeft;
      return paddingLeft + (idx / Math.max(1, numDates - 1)) * chartWidth;
    };

    const yPct = (pct: number) =>
      paddingTop + (1 - (pct - viewMin) / viewRange) * chartHeight;

    const gridPcts = [0, 50, 100];

    return (
      <View>
        <View style={[styles.container, { height }]}>
          <Svg width={screenWidth} height={height}>
            <Rect
              x={paddingLeft}
              y={yPct(100)}
              width={chartWidth}
              height={yPct(0) - yPct(100)}
              fill={Colors.chartRangeGreen}
              rx={4}
            />
            {gridPcts.map((pct) => (
              <React.Fragment key={pct}>
                <Line
                  x1={paddingLeft}
                  y1={yPct(pct)}
                  x2={screenWidth - paddingRight}
                  y2={yPct(pct)}
                  stroke={Colors.chartGrid}
                  strokeWidth={1}
                  strokeDasharray="4,4"
                />
                <SvgText
                  x={paddingLeft - 6}
                  y={yPct(pct) + 4}
                  fontSize={9}
                  fill={Colors.textTertiary}
                  textAnchor="end"
                >
                  {pct}%
                </SvgText>
              </React.Fragment>
            ))}

            {normalized.map((s) => {
              if (s.normalizedData.length < 1) return null;
              const points = s.normalizedData.map((d) => ({
                x: xForDate(d.date),
                y: yPct(d.pct),
              }));
              const pathD = points
                .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
                .join(" ");
              return (
                <React.Fragment key={s.name}>
                  <Path
                    d={pathD}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {points.map((p, i) => (
                    <Circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={4}
                      fill={Colors.surface}
                      stroke={s.color}
                      strokeWidth={2}
                    />
                  ))}
                </React.Fragment>
              );
            })}

            {allDates.map((date, i) => {
              if (numDates <= 6 || i % Math.ceil(numDates / 6) === 0 || i === numDates - 1) {
                const d = new Date(date);
                const label = `${d.getMonth() + 1}/${d.getDate()}`;
                return (
                  <SvgText
                    key={date}
                    x={xForDate(date)}
                    y={height - 8}
                    fontSize={10}
                    fill={Colors.textTertiary}
                    textAnchor="middle"
                  >
                    {label}
                  </SvgText>
                );
              }
              return null;
            })}
          </Svg>
        </View>

        <View style={styles.legendRow}>
          {normalized.map((s) => (
            <View key={s.name} style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: s.color }]} />
              <Text style={styles.legendLabel} numberOfLines={1}>{s.name}</Text>
            </View>
          ))}
        </View>
        <View style={styles.overlayNote}>
          <Text style={styles.overlayNoteText}>Green band = normal range for each biomarker</Text>
        </View>
      </View>
    );
  }

  const values = data.map((d) => d.value);
  let minVal = Math.min(...values);
  let maxVal = Math.max(...values);

  if (referenceMin != null) minVal = Math.min(minVal, referenceMin);
  if (referenceMax != null) maxVal = Math.max(maxVal, referenceMax);

  const padding = (maxVal - minVal) * 0.15 || 10;
  minVal -= padding;
  maxVal += padding;

  const xScale = (i: number) =>
    paddingLeft + (i / Math.max(1, data.length - 1)) * chartWidth;
  const yScale = (v: number) =>
    paddingTop + (1 - (v - minVal) / (maxVal - minVal)) * chartHeight;

  const pathPoints = data.map((d, i) => `${i === 0 ? "M" : "L"} ${xScale(i)} ${yScale(d.value)}`).join(" ");

  const gridLines = 4;
  const gridValues = Array.from(
    { length: gridLines },
    (_, i) => minVal + ((maxVal - minVal) / (gridLines - 1)) * i,
  );

  return (
    <View style={[styles.container, { height }]}>
      <Svg width={screenWidth} height={height}>
        {referenceMin != null && referenceMax != null && (
          <Rect
            x={paddingLeft}
            y={yScale(referenceMax)}
            width={chartWidth}
            height={yScale(referenceMin) - yScale(referenceMax)}
            fill={Colors.chartRangeGreen}
            rx={4}
          />
        )}

        {gridValues.map((val, i) => (
          <React.Fragment key={i}>
            <Line
              x1={paddingLeft}
              y1={yScale(val)}
              x2={screenWidth - paddingRight}
              y2={yScale(val)}
              stroke={Colors.chartGrid}
              strokeWidth={1}
              strokeDasharray="4,4"
            />
            <SvgText
              x={paddingLeft - 8}
              y={yScale(val) + 4}
              fontSize={10}
              fill={Colors.textTertiary}
              textAnchor="end"
            >
              {val % 1 === 0 ? val.toString() : val.toFixed(1)}
            </SvgText>
          </React.Fragment>
        ))}

        <Path
          d={pathPoints}
          fill="none"
          stroke={Colors.chartLine}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {data.map((d, i) => {
          const status =
            (referenceMin != null && d.value < referenceMin) ||
            (referenceMax != null && d.value > referenceMax)
              ? Colors.statusYellow
              : Colors.chartLine;

          return (
            <React.Fragment key={i}>
              <Circle
                cx={xScale(i)}
                cy={yScale(d.value)}
                r={5}
                fill={Colors.surface}
                stroke={status}
                strokeWidth={2.5}
              />
            </React.Fragment>
          );
        })}

        {data.map((d, i) => {
          if (data.length <= 6 || i % Math.ceil(data.length / 6) === 0 || i === data.length - 1) {
            const date = new Date(d.date);
            const label = `${date.getMonth() + 1}/${date.getDate()}`;
            return (
              <SvgText
                key={`label-${i}`}
                x={xScale(i)}
                y={height - 8}
                fontSize={10}
                fill={Colors.textTertiary}
                textAnchor="middle"
              >
                {label}
              </SvgText>
            );
          }
          return null;
        })}

        {data.map((d, i) => {
          const tags = tagsByDate[d.date];
          if (!tags || tags.length === 0) return null;
          const cx = xScale(i);
          const cy = yScale(d.value);
          const tagLabel = tags[0].length > 8 ? tags[0].slice(0, 7) + "…" : tags[0];
          return (
            <React.Fragment key={`tag-${i}`}>
              <Circle
                cx={cx}
                cy={cy - 16}
                r={6}
                fill={Colors.warning}
                opacity={0.9}
              />
              <SvgText
                x={cx}
                y={cy - 12}
                fontSize={7}
                fill="#fff"
                textAnchor="middle"
                fontWeight="bold"
              >
                T
              </SvgText>
              <SvgText
                x={cx}
                y={cy - 26}
                fontSize={9}
                fill={Colors.warning}
                textAnchor="middle"
              >
                {tagLabel}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    overflow: "hidden",
    padding: 8,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    fontSize: 14,
    color: Colors.textTertiary,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 10,
    paddingHorizontal: 4,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: 160,
  },
  legendSwatch: {
    width: 14,
    height: 4,
    borderRadius: 2,
  },
  legendLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: "500" as const,
  },
  overlayNote: {
    marginTop: 4,
  },
  overlayNoteText: {
    fontSize: 11,
    color: Colors.textTertiary,
    paddingHorizontal: 4,
  },
});
