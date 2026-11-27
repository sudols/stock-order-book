export function getCurrencySymbol(symbol?: string): string {
  return symbol === 'TSLA' ? '$' : '₹';
}

export function formatInstrumentPrice(
  value: number,
  symbol?: string,
  decimals: number = 2,
): string {
  const currency = getCurrencySymbol(symbol);
  const locale = symbol === 'TSLA' ? 'en-US' : 'en-IN';
  return `${currency}${value.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}
