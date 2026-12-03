export default function BankTabs({ banks, value, onChange }) {
  return (
    <div className="flex rounded-full border border-white/10 p-1">
      {banks.map((bank) => (
        <button
          key={bank}
          type="button"
          aria-pressed={value === bank}
          onClick={() => onChange(bank)}
          className={`flex-1 rounded-full px-3 py-2 text-[12px] font-bold ${
            value === bank ? "bg-[#FF7A00] text-black" : "text-gray-400"
          }`}
        >
          {bank}
        </button>
      ))}
    </div>
  );
}
