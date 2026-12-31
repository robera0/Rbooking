// The only page a sign-in link may send someone on to: paying for their order.
const PAY_PAGE = /^\/tickets_home\/verify\/[a-f0-9]{24}$/i;

export const safeNext = (value) => (PAY_PAGE.test(value ?? "") ? value : "");
