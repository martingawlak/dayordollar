/** Adds sales tax to a Stripe checkout as its own line after the first. `bps` is hundredths of a percent: 700 is 7%. */
export function addTax(params: URLSearchParams, cents: number, bps: number): number {
  const tax = Math.round((cents * bps) / 10000);
  if (tax > 0) {
    params.set("line_items[1][quantity]", "1");
    params.set("line_items[1][price_data][currency]", "usd");
    params.set("line_items[1][price_data][unit_amount]", String(tax));
    params.set("line_items[1][price_data][product_data][name]", `Sales tax (${bps / 100}%)`);
  }
  return tax;
}
