const widths = { 58: 30, 80: 40 };

function printable(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrap(value, width) {
  const text = printable(value);
  if (!text) return [];
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + word.length + 1 <= width) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    while (line.length > width) {
      lines.push(line.slice(0, width));
      line = line.slice(width);
    }
  }
  if (line) lines.push(line);
  return lines;
}

function center(value, width) {
  return wrap(value, width).map((line) => `${" ".repeat(Math.floor((width - line.length) / 2))}${line}`);
}

function pair(left, right, width) {
  const amount = printable(right);
  if (!amount) return wrap(left, width);
  if (amount.length >= width) return [...wrap(left, width), amount.slice(0, width)];
  const labelLines = wrap(left, width - amount.length - 1);
  const lines = labelLines.length ? labelLines : [""];
  const last = lines.pop();
  return [...lines, `${last}${" ".repeat(width - last.length - amount.length)}${amount}`];
}

function formatRawReceipt(snapshot) {
  const width = widths[snapshot.paperWidth];
  if (!width || !Array.isArray(snapshot.header) || !Array.isArray(snapshot.items)) {
    throw new Error("Dados do comprovante invalidos.");
  }
  const lines = [];
  const divider = "-".repeat(width);
  for (const value of snapshot.header) lines.push(...center(value, width));
  lines.push(divider, ...center(snapshot.title, width));
  for (const value of snapshot.meta ?? []) lines.push(...wrap(value, width));
  lines.push(divider);
  for (const item of snapshot.items) {
    lines.push(...wrap(`${item.code} ${item.name}`, width));
    lines.push(...pair(item.quantity, item.total, width));
    if (item.discount) lines.push(...pair("Desconto no item", item.discount, width));
  }
  lines.push(divider);
  for (const total of snapshot.totals ?? []) lines.push(...pair(total.label, total.value, width));
  lines.push(divider);
  if (snapshot.payment) lines.push(...pair(snapshot.payment.label, snapshot.payment.value, width));
  lines.push(divider, ...center(snapshot.warning, width), ...center(snapshot.footer, width));
  if (lines.some((line) => line.length > width)) throw new Error("Linha do comprovante excede a largura do papel.");
  // Leave the final lines past the MP-5100 print head and tear bar.
  const data = Buffer.from(`${lines.join("\r\n")}${"\r\n".repeat(12)}`, "ascii");
  if (data.length > 64_000) throw new Error("Comprovante longo demais para impressao direta.");
  return data;
}

module.exports = { formatRawReceipt };
