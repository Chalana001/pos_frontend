const decimalKey = (value, scale = 2) => {
  if (value == null || value === "") return "0";
  const source = String(value).trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(source)) return source;
  const negative = source.startsWith("-");
  const unsigned = source.replace(/^[+-]/, "");
  const [whole = "0", fraction = ""] = unsigned.split(".");
  const digits = fraction.padEnd(scale + 1, "0");
  let scaled = BigInt(`${whole || "0"}${digits.slice(0, scale)}`);
  if (digits[scale] >= "5") scaled += 1n;
  const base = 10n ** BigInt(scale);
  const integer = scaled / base;
  const remainder = String(scaled % base).padStart(scale, "0").replace(/0+$/, "");
  const normalized = remainder ? `${integer}.${remainder}` : String(integer);
  return negative && scaled !== 0n ? `-${normalized}` : normalized;
};

const purchaseDuplicateKey = (row) => JSON.stringify([
  String(row.itemId ?? ""),
  decimalKey(row.costPrice),
  decimalKey(row.sellingPrice),
  row.expiryDate || null,
  decimalKey(row.qty, 3),
]);

export const findPurchaseDuplicates = (rows) => {
  const firstByKey = new Map();
  const duplicates = [];
  rows.forEach((row, rowIndex) => {
    const key = purchaseDuplicateKey(row);
    const firstIndex = firstByKey.get(key);
    if (firstIndex === undefined) firstByKey.set(key, rowIndex);
    else duplicates.push({ rowIndex, duplicateOfRowIndex: firstIndex });
  });
  return duplicates;
};
