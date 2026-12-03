// TCMB günlük kur XML'ini ayrıştırır (https://www.tcmb.gov.tr/kurlar/today.xml)
export function parseTcmbXml(xml: string): { USD: number; EUR: number; date: string } | null {
  const pick = (code: string) => {
    const block = xml.match(new RegExp(`<Currency[^>]*CurrencyCode="${code}"[\\s\\S]*?</Currency>`));
    if (!block) return null;
    const sell = block[0].match(/<ForexSelling>([\d.]+)<\/ForexSelling>/);
    return sell ? Number(sell[1]) : null;
  };
  const USD = pick("USD");
  const EUR = pick("EUR");
  const date = xml.match(/Tarih="([^"]+)"/)?.[1] ?? "";
  if (!USD || !EUR) return null;
  return { USD, EUR, date };
}
