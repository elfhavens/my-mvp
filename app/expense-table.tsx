export type Expense = {
  id: string;
  amount_krw: number;
  created_at: string;
};

export const amountFormat = new Intl.NumberFormat("ko-KR");

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

export function ExpenseTable({ expenses }: { expenses: Expense[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="border-b text-left">
        <tr><th scope="col" className="py-2">기록 일시</th><th scope="col" className="py-2 text-right">금액</th></tr>
      </thead>
      <tbody className="divide-y">
        {expenses.map((expense) => (
          <tr key={expense.id}>
            <td className="py-2"><time dateTime={expense.created_at}>{dateFormat.format(new Date(expense.created_at))}</time></td>
            <td className="py-2 text-right tabular-nums">{amountFormat.format(expense.amount_krw)}원</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
