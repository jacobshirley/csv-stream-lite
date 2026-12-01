[**csv-stream-lite**](../README.md)

---

[csv-stream-lite](../packages.md) / CsvEntityOptions

# Interface: CsvEntityOptions

Options for configuring CSV entity parsing.

## Extended by

- [`CsvOptions`](CsvOptions.md)

## Properties

### escapeChar?

> `optional` **escapeChar**: `string`

Character used to escape special characters. Must be a single ASCII character. Defaults to '"'

---

### newline?

> `optional` **newline**: `string`

String used to denote new lines. Must be ASCII. Defaults to auto-detected '\r', '\n', or '\r\n'

---

### quoteChar?

> `optional` **quoteChar**: `string`

Character used to quote fields. Must be a single ASCII character. Defaults to escapeChar value

---

### separator?

> `optional` **separator**: `string`

Character used to separate fields. Must be a single ASCII character. Defaults to ','

---

### trim?

> `optional` **trim**: `boolean`

Whether to trim whitespace from fields. Defaults to false. NOTE: this option is not supported when streaming, as trimming requires buffering the entire field.
