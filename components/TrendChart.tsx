import React from "react";
import { View, Text, StyleSheet, Dimensions } from "react-native";
import Svg, { Path, Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import Colors from "@/constants/colors";

interface DataPoint {
  date: string;
  value: number;
}

interface TrendChartProps {
  data: DataPoint[];
  referenceMin?: number | null;
  referenceMax?: number | null;
  unit?: string;
  height?: number;
}

export function TrendChart({
  data,
  referenceMin,
  referenceMax,
  unit = "",
  height = 200,
}: TrendChartProps) {
  if (data.length === 0) {
    return (
      <View style={[styles.container, { height }]}>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No data to display yet</Text>
        </View>
      </View>
    );
  }

  const width = Dimensions.get("window").width - 48;
  const paddingLeft = 48;
  const paddingRight = 16;
  const paddingTop = 20;
  const paddingBottom = 36;
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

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
      <Svg width={width} height={height}>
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
              x2={width - paddingRight}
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
});
