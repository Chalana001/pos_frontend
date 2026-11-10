import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEM_TABLE_CONFIG_DEFAULTS,
  parseItemTableConfig,
} from '../receiptSettings.js';

test('legacy item table config keeps derived secondary typography unset', () => {
  const config = parseItemTableConfig(JSON.stringify({
    layout: 'STACKED',
    showQty: true,
    labelItem: 'ITEM',
  }));

  assert.equal(config.layout, 'STACKED');
  assert.equal(config.showQty, true);
  assert.equal(config.secondaryFontSize, null);
});

test('secondary settings normalize valid and invalid values without dropping existing fields', () => {
  const config = parseItemTableConfig(JSON.stringify({
    layout: 'COLUMNS',
    showHeader: false,
    labelQty: 'QUANTITY',
    showStrike: false,
    secondaryFontSize: 13.6,
  }));

  assert.equal(config.secondaryFontSize, 14);
  assert.equal(config.showHeader, false);
  assert.equal(config.labelQty, 'QUANTITY');
  assert.equal(config.showStrike, false);

  const invalid = parseItemTableConfig(JSON.stringify({ secondaryFontSize: 'not-a-number' }));
  assert.equal(invalid.secondaryFontSize, null);
});

test('secondary size is clamped to the shared font-size range', () => {
  assert.equal(parseItemTableConfig(JSON.stringify({ secondaryFontSize: 2 })).secondaryFontSize, 8);
  assert.equal(parseItemTableConfig(JSON.stringify({ secondaryFontSize: 99 })).secondaryFontSize, 24);
});

test('malformed item table JSON falls back safely', () => {
  const config = parseItemTableConfig('{not valid json');
  assert.equal(config.layout, ITEM_TABLE_CONFIG_DEFAULTS.layout);
  assert.equal(config.secondaryFontSize, null);
});
