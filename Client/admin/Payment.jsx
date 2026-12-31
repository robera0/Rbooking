import {
  Cards,
} from "./Cards";
import {
  Receipt,
  Loader2
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import api from "../src/Context/api/api.config";
import TelebirrBreakdown from "./TelebirrBreakdown";
import { useSales } from "./api/sales.api";

const Payment = () => {
  const { data: sales, isLoading: salesLoading } = useSales();

  const { data: stats, isLoading } = useQuery({
    queryKey: ['adminDashboardStats'],
    queryFn: async () => {
      const res = await api.get(`/api/auth/admin/analytics/dashboard`);
      return res.data.data;
    }
  });

  if (isLoading) {
    return (
      <div className="w-full h-[60vh] flex flex-col items-center justify-center space-y-4">
        <Loader2 size={48} className="text-[#FF7A00] animate-spin" />
        <p className="text-gray-500 font-black uppercase tracking-[0.2em]">Locating Ledgers...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-end mb-8 border-b border-white/[0.04] pb-6">
        <div className="space-y-2">
          <h1 className="text-2xl md:text-5xl font-black uppercase tracking-tighter leading-none">
            Payments & <span className="text-[#FF7A00]">Commission</span>
          </h1>
          <div className="w-12 md:w-16 h-1 md:h-1.5 bg-[#FF7A00]" />
        </div>
      </div>

      {/* Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Cards
          header="Total Earnings"
          num={`${stats?.revenue?.totalEarnings?.toLocaleString() || "0"} ETB`}
          topicons={<Receipt strokeWidth={2.5} className="w-6 h-6 text-[#FF7A00]" />}
          percent_change={`+ ${stats?.revenue?.recentEarnings?.toLocaleString() || "0"} ETB`}
          daily_diff="Past 30 Days"
          bg="bg-[#FF7A00]/10"
        />
        <Cards
          header="Platform Commission"
          num={`${stats?.revenue?.platformCommission?.toLocaleString() || "0"} ETB`}
          topicons={<Receipt strokeWidth={2.5} className="w-6 h-6 text-[#5EC750]" />}
          percent_change={`+ ${stats?.revenue?.recentCommission?.toLocaleString() || "0"} ETB`}
          daily_diff="Past 30 Days"
          bg="bg-[#5EC750]/10"
        />
        <Cards
          header="Avg. Daily Commission"
          num={`${(stats?.revenue?.recentCommission / 30 || 0).toFixed(2).toLocaleString()} ETB`}
          topicons={<Receipt strokeWidth={2.5} className="w-6 h-6 text-purple-500" />}
          percent_change={`${(stats?.revenue?.commissionRate * 100) || 0}%`}
          daily_diff="Current Rate"
          bg="bg-purple-500/10"
        />
      </div>

      {/* Money received on each Telebirr number, across all events */}
      <TelebirrBreakdown rows={sales?.byTelebirr} isLoading={salesLoading} />

    </div>
  );
};

export default Payment;
