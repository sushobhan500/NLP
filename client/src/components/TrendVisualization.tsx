import { useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { Loader2, TrendingUp } from "lucide-react";

interface TrendVisualizationProps {
  testNames: string[];
}

export function TrendVisualization({ testNames }: TrendVisualizationProps) {
  const trendsQuery = trpc.reports.compareTrends.useQuery(
    { testNames },
    { enabled: testNames.length > 0 }
  );

  const chartData = useMemo(() => {
    if (!trendsQuery.data) return [];

    // Transform data for Recharts: [{ date: '2023-01-01', Hemoglobin: 14.2, WBC: 7.2 }, ...]
    const dateMap: Record<string, any> = {};

    Object.entries(trendsQuery.data).forEach(([testName, dataPoints]) => {
      dataPoints.forEach((dp: any) => {
        if (!dateMap[dp.date]) {
          dateMap[dp.date] = { date: dp.date };
        }
        dateMap[dp.date][testName] = dp.value;
      });
    });

    return Object.values(dateMap).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [trendsQuery.data]);

  if (trendsQuery.isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!chartData.length) {
    return (
      <Card className="border-gray-200 bg-gray-50">
        <CardContent className="py-12 text-center text-gray-500">
          No trend data available for selected tests.
        </CardContent>
      </Card>
    );
  }

  const colors = ["#2563eb", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];

  return (
    <Card className="border-blue-100 shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          Lab Value Trends
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis 
                dataKey="date" 
                stroke="#64748b" 
                fontSize={12} 
                tickLine={false} 
                axisLine={false}
              />
              <YAxis 
                stroke="#64748b" 
                fontSize={12} 
                tickLine={false} 
                axisLine={false}
                tickFormatter={(value) => `${value}`}
              />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: '#fff', 
                  borderRadius: '8px', 
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'
                }}
              />
              <Legend />
              {testNames.map((name, index) => (
                <Line
                  key={name}
                  type="monotone"
                  dataKey={name}
                  stroke={colors[index % colors.length]}
                  strokeWidth={2}
                  dot={{ r: 4, strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
