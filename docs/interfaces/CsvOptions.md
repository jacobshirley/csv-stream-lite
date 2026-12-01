[**csv-stream-lite**](../README.md)

---

[csv-stream-lite](../packages.md) / CsvOptions

# Interface: CsvOptions\<T, I\>

Options for configuring a [Csv](../classes/Csv.md) parser.

## Extends

- [`CsvEntityOptions`](CsvEntityOptions.md)

## Type Parameters

### T

`T` _extends_ `object`

The object type for each row when reading as objects

### I

`I` = `unknown`

The intermediate row type before transformation

## Properties

### escapeChar?

> `optional` **escapeChar**: `string`

Character used to escape special characters. Must be a single ASCII character. Defaults to '"'

#### Inherited from

[`CsvEntityOptions`](CsvEntityOptions.md).[`escapeChar`](CsvEntityOptions.md#escapechar)

---

### headers?

> `optional` **headers**: `string`[]

Explicit headers to use instead of reading them from the first row

---

### ignoreUtf8Bom?

> `optional` **ignoreUtf8Bom**: `boolean`

Whether to skip a leading UTF-8 BOM if present. Defaults to true

---

### includeExtraCells?

> `optional` **includeExtraCells**: `boolean`

Whether to include extra cells beyond defined headers. Defaults to false

---

### newline?

> `optional` **newline**: `string`

String used to denote new lines. Must be ASCII. Defaults to auto-detected '\r', '\n', or '\r\n'

#### Inherited from

[`CsvEntityOptions`](CsvEntityOptions.md).[`newline`](CsvEntityOptions.md#newline)

---

### quoteChar?

> `optional` **quoteChar**: `string`

Character used to quote fields. Must be a single ASCII character. Defaults to escapeChar value

#### Inherited from

[`CsvEntityOptions`](CsvEntityOptions.md).[`quoteChar`](CsvEntityOptions.md#quotechar)

---

### readHeaders?

> `optional` **readHeaders**: `boolean`

Whether to treat the first row as a header row. Defaults to true

---

### separator?

> `optional` **separator**: `string`

Character used to separate fields. Must be a single ASCII character. Defaults to ','

#### Inherited from

[`CsvEntityOptions`](CsvEntityOptions.md).[`separator`](CsvEntityOptions.md#separator)

---

### shape?

> `optional` **shape**: [`CsvObjectShape`](../type-aliases/CsvObjectShape.md)\<`T`\>

Shape definition mapping headers to type transformers

---

### strictColumns?

> `optional` **strictColumns**: `boolean`

Whether to enforce exact column count matching headers. Defaults to false

---

### transform()?

> `optional` **transform**: (`row`) => `T`

Optional function to transform each parsed row

#### Parameters

##### row

`I`

#### Returns

`T`

---

### trim?

> `optional` **trim**: `boolean`

Whether to trim whitespace from fields. Defaults to false. NOTE: this option is not supported when streaming, as trimming requires buffering the entire field.

#### Inherited from

[`CsvEntityOptions`](CsvEntityOptions.md).[`trim`](CsvEntityOptions.md#trim)
