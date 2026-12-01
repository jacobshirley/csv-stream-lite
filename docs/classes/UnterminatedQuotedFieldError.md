[**csv-stream-lite**](../README.md)

---

[csv-stream-lite](../packages.md) / UnterminatedQuotedFieldError

# Class: UnterminatedQuotedFieldError

Error thrown when the input ends inside a quoted field (the closing quote is missing).
Extends [EofReachedError](EofReachedError.md), so existing `instanceof EofReachedError` checks keep working.

## Extends

- [`EofReachedError`](EofReachedError.md)

## Constructors

### Constructor

> **new UnterminatedQuotedFieldError**(`message?`): `UnterminatedQuotedFieldError`

#### Parameters

##### message?

`string`

#### Returns

`UnterminatedQuotedFieldError`

#### Inherited from

[`EofReachedError`](EofReachedError.md).[`constructor`](EofReachedError.md#constructor)

### Constructor

> **new UnterminatedQuotedFieldError**(`message?`, `options?`): `UnterminatedQuotedFieldError`

#### Parameters

##### message?

`string`

##### options?

`ErrorOptions`

#### Returns

`UnterminatedQuotedFieldError`

#### Inherited from

[`EofReachedError`](EofReachedError.md).[`constructor`](EofReachedError.md#constructor)
