import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let buildPosReceiptHtml;
let viteServer;

before(async () => {
  viteServer = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  ({ buildPosReceiptHtml } = await viteServer.ssrLoadModule('/src/utils/buildPosReceiptHtml.js'));
});

after(async () => {
  await viteServer?.close();
});

const makeItems = (count) => Array.from({ length: count }, (_, index) => ({
  name: index % 3 === 0
    ? `Long English item ${index} with a description that wraps safely`
    : index % 3 === 1
      ? `සිංහල අයිතමය ${index} දිගු නමක් සහ විස්තරයක්`
      : `Mixed Item ${index} මිශ්‍ර Sinhala English name`,
  qty: (index % 5) + 1,
  qtyUnit: 'PCS',
  unitPrice: 125 + index,
  lineTotal: 100 + index,
  lineDiscount: index % 2 === 0 ? 25 : 0,
  warrantyLabel: index % 4 === 0 ? 'One year warranty' : '',
  warrantyPeriodValue: index % 4 === 0 ? 1 : null,
  warrantyPeriodUnit: index % 4 === 0 ? 'YEAR' : null,
}));

const buildReceipt = (count, layout, secondaryFontSize) => {
  const itemConfig = {
    layout,
    showHeader: true,
    showUnitPrice: true,
    showQty: true,
    showStrike: true,
    showQtyUnit: true,
    showDiscountLine: true,
    ...(secondaryFontSize === undefined ? {} : { secondaryFontSize }),
  };
  const templateLines = [
    { id: 'store', type: 'STORE_NAME', align: 'center', fontSize: 16, bold: true },
    {
      id: 'items',
      type: 'ITEM_TABLE',
      align: 'left',
      fontSize: 11,
      customText: JSON.stringify(itemConfig),
    },
    { id: 'total', type: 'NET_TOTAL', align: 'split', fontSize: 14, bold: true },
  ];

  return buildPosReceiptHtml({
    settings: {
      paperWidthMm: 80,
      receiptFontFamily: 'COURIER_NEW',
      templateLines: JSON.stringify(templateLines),
      showWarranty: true,
      currencySymbol: 'LKR',
      printerCopies: 1,
    },
    branchData: { name: 'Main Branch' },
    storeName: 'Newron Stores',
    orderData: { invoiceNo: `INV-${count}`, netTotal: count * 100 },
    items: makeItems(count),
  });
};

test('legacy item table output keeps the original derived 9px secondary styling', () => {
  const html = buildReceipt(5, 'STACKED');
  assert.match(html, /font-size:9px;color:#444/);
  assert.match(html, /font-size:9px;color:#888/);
  assert.doesNotMatch(html, /font-size:13px;color:#111/);
});

test('secondary size affects only secondary item text and preserves standard colors', () => {
  const html = buildReceipt(5, 'COLUMNS', 13);
  assert.match(html, /font-size:13px;color:#444/);
  assert.match(html, /font-size:11px/);
  assert.match(html, /<s style="font-size:13px;color:#888">/);
  assert.match(html, /\.credits\{margin-top:4px;text-align:center;font-size:10px;color:#333/);
});

test('72mm and 80mm source widths reach both page and bill CSS', () => {
  const buildWidth = (paperWidthMm) => buildPosReceiptHtml({
    settings: {
      paperWidthMm,
      receiptFontFamily: 'COURIER_NEW',
      templateLines: JSON.stringify([{ id: 'store', type: 'STORE_NAME', align: 'center', fontSize: 11 }]),
    },
    storeName: 'Width test',
    items: [],
  });

  assert.match(buildWidth(72), /@page\{size:72mm auto;margin:0\}/);
  assert.match(buildWidth(72), /\.bill\{width:72mm;padding:4mm/);
  assert.match(buildWidth(80), /@page\{size:80mm auto;margin:0\}/);
  assert.match(buildWidth(80), /\.bill\{width:80mm;padding:4mm/);
});

for (const layout of ['COLUMNS', 'STACKED']) {
  for (const count of [5, 30, 50, 100, 200]) {
    test(`${layout} preserves every item and footer for ${count} items`, () => {
      const html = buildReceipt(count, layout, 12);
      assert.equal((html.match(/class="item-name"/g) || []).length, count);
      assert.equal((html.match(/SOFTWARE BY ZENSYS SOLUTIONS/g) || []).length, 1);
      assert.equal((html.match(/Smart Retail Solutions \| 0704589764/g) || []).length, 1);
      assert.equal((html.match(/two-col grand/g) || []).length, 1);
      assert.match(html, /@page\{size:80mm auto;margin:0\}/);
      assert.match(html, /page-break-after:always/);
      assert.match(html, /<colgroup>/);
      assert.doesNotMatch(html, /undefined|null/);
    });
  }
}

test('larger item sets produce larger source documents without duplicating the footer', () => {
  const shortHtml = buildReceipt(5, 'STACKED');
  const longHtml = buildReceipt(200, 'STACKED');
  assert.ok(longHtml.length > shortHtml.length * 10);
  assert.equal((longHtml.match(/SOFTWARE BY ZENSYS SOLUTIONS/g) || []).length, 1);
});
