import { describe, expect, it } from 'vitest'
import {
    CsvCell,
    Csv,
    CsvRow,
    EofReachedError,
    UnterminatedQuotedFieldError,
} from '../../src'

describe('CSV parsing', () => {
    describe('Cell by cell parsing', () => {
        it('should parse cells individually to save memory', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new CsvCell(csv)

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })

        it('should parse cells with leading and trailing whitespace', () => {
            const csv = `  name  ,  age  ,  city  \n  Alice  ,  30  ,  New York  \n  Bob  ,  25  ,  Los Angeles  `
            const parser = new CsvCell(csv)

            expect(parser.read()).toBe('  name  ')
            expect(parser.read()).toBe('  age  ')
            expect(parser.read()).toBe('  city  ')
            expect(parser.read()).toBe('  Alice  ')
            expect(parser.read()).toBe('  30  ')
            expect(parser.read()).toBe('  New York  ')
            expect(parser.read()).toBe('  Bob  ')
            expect(parser.read()).toBe('  25  ')
            expect(parser.read()).toBe('  Los Angeles  ')
        })

        it('should parse cells as different data types', () => {
            const csv = `name,age,isStudent,balance\nAlice,30,true,1000.50\nBob,25,false,500.75`
            const parser = new CsvCell(csv)

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('isStudent')
            expect(parser.read()).toBe('balance')
            expect(parser.read()).toBe('Alice')
            expect(parser.readAs(Number)).toBe(30)
            expect(parser.read()).toBe('true')
            expect(parser.readAs(Number)).toBe(1000.5)
            expect(parser.read()).toBe('Bob')
            expect(parser.readAs(Number)).toBe(25)
            expect(parser.readAs(Boolean)).toBe(false)
            expect(parser.readAs(Number)).toBe(500.75)
        })

        it('should parse quoted cells correctly', () => {
            const csv = `"name","age","city"\n"Alice","30","New York"\n"Bob","25","Somewhere,   Los Angeles"`
            const parser = new CsvCell(csv)

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Somewhere,   Los Angeles')
        })

        it('should handle escaped quotes within quoted cells', () => {
            const csv = `"name","quote"\n"Alice","She said, ""Hello!"""\n"Bob","He replied, ""Hi!"""`
            const parser = new CsvCell(csv)

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('quote')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('She said, "Hello!"')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('He replied, "Hi!"')
        })

        it('should handle different line endings', () => {
            const csv = `name,age,city\r\nAlice,30,New York\r\nBob,25,Los Angeles`
            const parser = new CsvCell(csv)

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })

        it('should handle custom newline strings - pipe', () => {
            const csv = `name,age,city|Alice,30,New York|Bob,25,Los Angeles`
            const parser = new CsvCell(csv, { newline: '|' })

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })

        it('should handle custom newline strings - multi-character', () => {
            const csv = `name,age,city<EOL>Alice,30,New York<EOL>Bob,25,Los Angeles`
            const parser = new CsvCell(csv, { newline: '<EOL>' })

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })

        it('should handle different separators', () => {
            const csv = `name;age;city\nAlice;30;New York\nBob;25;Los Angeles`
            const parser = new CsvCell(csv, { separator: ';' })

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })

        it('should parse large cells in chunks', () => {
            const largeText = 'A'.repeat(10)
            const csv = `"${largeText}",123,Some City`
            const parser = new CsvCell(csv)
            parser.maxBufferSize = 1
            parser.chunkSize = 1

            const stream = parser.stream()
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().value).toBe('A')
            expect(stream.next().done).toBe(true)
            expect(parser.read()).toBe('123')
            expect(parser.read()).toBe('Some City')
        })

        it('should parse large cells in chunks asynchronously', async () => {
            const largeText = 'B'.repeat(10)
            const csv = `"${largeText}",456,Another City`
            const parser = new CsvCell(csv)

            parser.maxBufferSize = 2
            parser.chunkSize = 2

            const stream = parser.streamAsync()
            const chunks: string[] = []

            for await (const chunk of stream) {
                chunks.push(chunk)
            }

            expect((await stream.next()).done).toBe(true)

            expect(chunks).toEqual(['BB', 'BB', 'BB', 'BB', 'BB'])
            expect(parser.read()).toBe('456')
            expect(parser.read()).toBe('Another City')
        })

        it('should read cells asynchronously', async () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            let parser = new CsvCell(csv)

            expect(await parser.readAsync()).toBe('name')
            expect(await parser.readAsync()).toBe('age')
            expect(await parser.readAsync()).toBe('city')
            expect(await parser.readAsync()).toBe('Alice')
            expect(await parser.readAsync()).toBe('30')
            expect(await parser.readAsync()).toBe('New York')
            expect(await parser.readAsync()).toBe('Bob')
            expect(await parser.readAsync()).toBe('25')
            expect(await parser.readAsync()).toBe('Los Angeles')
            await expect(() => parser.readAsync()).rejects.toThrowError(
                'No more data to read',
            )

            parser = new CsvCell(
                (async function* () {
                    yield csv
                })(),
            )

            expect(await parser.readAsync()).toBe('name')
            expect(await parser.readAsync()).toBe('age')
            expect(await parser.readAsync()).toBe('city')
            expect(await parser.readAsync()).toBe('Alice')
            expect(await parser.readAsync()).toBe('30')
            expect(await parser.readAsync()).toBe('New York')
            expect(await parser.readAsync()).toBe('Bob')
            expect(await parser.readAsync()).toBe('25')
            expect(await parser.readAsync()).toBe('Los Angeles')
            await expect(() => parser.readAsync()).rejects.toThrowError(
                'No more data to read',
            )
        })

        it('should handle multi-character custom newline split across buffer boundaries', async () => {
            const csv = `name,age<EOL>Alice,30<EOL>Bob,25`
            const parser = new CsvCell(
                (async function* () {
                    // Yield data in small chunks to force buffer boundaries
                    // that split the <EOL> newline sequence
                    yield 'name,age<E'
                    yield 'OL>Alice,3'
                    yield '0<EOL>Bob,'
                    yield '25'
                })(),
                { newline: '<EOL>' },
            )

            // Set a small buffer to force frequent refills
            parser.maxBufferSize = 5
            parser.chunkSize = 5

            expect(await parser.readAsync()).toBe('name')
            expect(await parser.readAsync()).toBe('age')
            expect(await parser.readAsync()).toBe('Alice')
            expect(await parser.readAsync()).toBe('30')
            expect(await parser.readAsync()).toBe('Bob')
            expect(await parser.readAsync()).toBe('25')
        })

        it('should be able to trim whitespace from cells', () => {
            const csv = `  name  ,  age  ,  city  \n  Alice  ,  30  ,  New York  \n  Bob  ,  25  ,  Los Angeles  `
            const parser = new CsvCell(csv, { trim: true })

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe('age')
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })

        it('should handle different quote and escape characters', () => {
            const csv = `'name','age with \\'escaped\\' quote','city'\n'Alice',30,'New York'\n'Bob',25,'Los Angeles'`
            const parser = new CsvCell(csv, {
                quoteChar: "'",
                escapeChar: '\\',
            })

            expect(parser.read()).toBe('name')
            expect(parser.read()).toBe("age with 'escaped' quote")
            expect(parser.read()).toBe('city')
            expect(parser.read()).toBe('Alice')
            expect(parser.read()).toBe('30')
            expect(parser.read()).toBe('New York')
            expect(parser.read()).toBe('Bob')
            expect(parser.read()).toBe('25')
            expect(parser.read()).toBe('Los Angeles')
        })
    })

    describe('Row parsing', () => {
        it('should parse a full row into cells', () => {
            const csv = `name,age,city`
            const row = new CsvRow(csv)

            const cells = row.read()
            expect(cells).toEqual(['name', 'age', 'city'])
        })

        it('should parse a full row with quoted cells', () => {
            const csv = `"name 2","age","city"`
            const row = new CsvRow(csv)

            const cells = row.read()
            expect(cells).toEqual(['name 2', 'age', 'city'])
        })

        it('should parse a full row asynchronously', async () => {
            const csv = `"name 3","age","city"`
            const row = new CsvRow(csv)

            const cells = await row.readAsync()
            expect(cells).toEqual(['name 3', 'age', 'city'])
        })

        it('should stream cells from a row', () => {
            const csv = `name,age,city`
            const row = new CsvRow(csv)

            const cellValues: string[] = []
            for (const cell of row.stream()) {
                cellValues.push(cell.read())
            }

            expect(cellValues).toEqual(['name', 'age', 'city'])
        })

        it('should stream cells from a row asynchronously', async () => {
            const csv = `name,age,city`
            const row = new CsvRow(csv)

            const cellValues: string[] = []
            for await (const cell of row.streamAsync()) {
                cellValues.push(await cell.readAsync())
            }

            expect(cellValues).toEqual(['name', 'age', 'city'])
        })
    })

    describe('Full parsing', () => {
        it('should parse full CSV into array of rows', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should parse a CSV at a low level, cell by cell', async () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const cells: string[] = []

            for await (const row of parser) {
                for await (const cell of row) {
                    cells.push(await cell.readAsync())
                }
            }

            expect(cells).toEqual([
                'name',
                'age',
                'city',
                'Alice',
                '30',
                'New York',
                'Bob',
                '25',
                'Los Angeles',
            ])
        })

        it('should parse full CSV into array of rows asynchronously', async () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = await parser.readAsync()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should parse full CSV from async iterable into array of rows asynchronously', async () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(
                (async function* () {
                    yield csv
                })(),
            )

            const stream = await parser.streamObjectsAsync()
            expect(await stream.next()).toEqual({
                done: false,
                value: { name: 'Alice', age: '30', city: 'New York' },
            })
            expect(await stream.next()).toEqual({
                done: false,
                value: { name: 'Bob', age: '25', city: 'Los Angeles' },
            })
            expect(await stream.next()).toEqual({
                done: true,
                value: undefined,
            })
        })

        it('should stream rows from CSV', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows: Array<{ name: string; age: string; city: string }> = []
            let headers: string[] = []

            for (const row of parser.stream()) {
                if (headers.length === 0) {
                    headers = row.read()
                } else {
                    rows.push(row.readObject({ headers }))
                }
            }

            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should stream rows from CSV asynchronously', async () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows: Array<{ name: string; age: string; city: string }> = []
            let headers: string[] = []

            const stream = await parser.streamAsync()
            for await (const row of stream) {
                if (headers.length === 0) {
                    headers = await row.readAsync()
                } else {
                    rows.push(await row.readObjectAsync({ headers }))
                }
            }

            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should be able to specify a custom shape for the CSV objects', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv(csv, {
                shape: {
                    name: String,
                    age: Number,
                    city: String,
                },
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: 30, city: 'New York' },
                { name: 'Bob', age: 25, city: 'Los Angeles' },
            ])
            //@ts-expect-error Verify that age is a number
            rows[0].age = '30'
        })

        it('should be able to transform CSV objects as they are read', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv(csv, {
                shape: {
                    fullName: String,
                    isAdult: Boolean,
                    location: String,
                },
                transform: (obj: {
                    name: string
                    age: string
                    city: string
                }) => ({
                    fullName: obj.name.toUpperCase(),
                    isAdult: Number(obj.age) >= 18,
                    location: obj.city,
                }),
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { fullName: 'ALICE', isAdult: true, location: 'New York' },
                { fullName: 'BOB', isAdult: true, location: 'Los Angeles' },
            ])

            rows[0].fullName = 'CHARLIE'
            rows[0].isAdult = false
            rows[0].location = 'Chicago'
            //@ts-expect-error Verify that fullName is a string
            rows[0].fullName = 123
            //@ts-expect-error Verify that isAdult is a boolean
            rows[0].isAdult = 'true'
            //@ts-expect-error Verify that location is a string
            rows[0].location = 456
            //@ts-expect-error Verify that age is not present
            rows[0].age = 30
        })
    })

    describe('Static helpers', () => {
        const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
        const shape = { name: String, age: Number, city: String }
        const expected = [
            { name: 'Alice', age: 30, city: 'New York' },
            { name: 'Bob', age: 25, city: 'Los Angeles' },
        ]

        it('Csv.parse should parse a CSV string directly into a typed array', () => {
            const rows = Csv.parse<{
                name: string
                age: number
                city: string
            }>(csv, { shape })

            expect(rows).toEqual(expected)
        })

        it('Csv.stream should instantiate a Csv instance for streaming', () => {
            const instance = Csv.stream<{
                name: string
                age: number
                city: string
            }>(csv, { shape })

            expect(instance).toBeInstanceOf(Csv)
            expect([...instance.streamObjects()]).toEqual(expected)
        })

        it('Csv.parseAsync should parse a CSV string directly into a typed array', async () => {
            const rows = await Csv.parseAsync<{
                name: string
                age: number
                city: string
            }>(csv, { shape })

            expect(rows).toEqual(expected)
        })

        it('Csv.streamAsync should instantiate a Csv instance for streaming', async () => {
            const instance = Csv.streamAsync<{
                name: string
                age: number
                city: string
            }>(csv, { shape })

            expect(instance).toBeInstanceOf(Csv)

            const rows: Array<{ name: string; age: number; city: string }> = []
            for await (const row of instance.streamObjectsAsync()) {
                rows.push(row)
            }
            expect(rows).toEqual(expected)
        })
    })

    describe('Edge cases', () => {
        it('should handle empty cells', () => {
            const csv = `name,age,city\nAlice,,New York\n,Bob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '', city: 'New York' },
                { name: '', age: 'Bob', city: '25' },
            ])
        })

        it('should handle rows with varying number of cells', () => {
            const csv = `name,age,city\nAlice,30\nBob,25,Los Angeles,ExtraData`
            const parser = new Csv<{
                name: string
                age: string
                city?: string
                extra?: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: undefined },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should be able to include extra cells when configured', () => {
            const csv = `name,age,city\nAlice,30\nBob,25,Los Angeles,ExtraData`
            const parser = new Csv<{
                name: string
                age: string
                city?: string
                extra?: string
            }>(csv, {
                includeExtraCells: true,
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: undefined },
                {
                    name: 'Bob',
                    age: '25',
                    city: 'Los Angeles',
                    extra_cell_1: 'ExtraData',
                },
            ])
        })

        it('should handle files with only headers', () => {
            const csv = `name,age,city`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([])
        })

        it('should handle empty files', () => {
            const csv = ``
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([])
        })

        it('should handle files with only newlines', () => {
            const csv = `\n\n\n`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([])
        })

        it('should handle different escape characters', () => {
            const csv = `name,quote\nAlice,|She said, ||Hello!|||\nBob,|He replied, ||Hi!|||`
            const parser = new Csv<{ name: string; quote: string }>(csv, {
                escapeChar: '|',
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', quote: 'She said, |Hello!|' },
                { name: 'Bob', quote: 'He replied, |Hi!|' },
            ])
        })

        it('should handle different separators in full parsing', () => {
            const csv = `name;age;city\nAlice;30;New York\nBob;25;Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, { separator: ';' })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should handle trailing newlines at end of file', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles\n\n`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should handle missing final newline at end of file', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should handle BOM markers at start of file', () => {
            const csv = `\uFEFF\uFEFFname,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, {
                ignoreUtf8Bom: true,
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should handle large files by streaming rows', async () => {
            const csvLines = ['name,age,city']
            for (let i = 0; i < 1000; i++) {
                csvLines.push(`User${i},${20 + (i % 30)},City${i}`)
            }
            const csv = csvLines.join('\n')
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv)

            const stream = await parser.streamObjects()
            let count = 0
            for await (const row of stream) {
                expect(row).toEqual({
                    name: `User${count}`,
                    age: `${20 + (count % 30)}`,
                    city: `City${count}`,
                })
                count++
            }

            expect(count).toBe(1000)
        })

        it('should be able to use custom headers', () => {
            const csv = `header1,header2,header3\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, {
                headers: ['name', 'age', 'city'],
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should be able to skip reading headers', () => {
            const csv = `name,age,city\nAlice,30,New York\nBob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, {
                readHeaders: false,
                headers: ['header1', 'header2', 'header3'],
            })

            const rows = parser.read()
            expect(rows).toEqual([
                { header1: 'name', header2: 'age', header3: 'city' },
                { header1: 'Alice', header2: '30', header3: 'New York' },
                { header1: 'Bob', header2: '25', header3: 'Los Angeles' },
            ])
        })

        it('should error if in strict mode and too many columns in a row', () => {
            const csv = `name,age,city\nAlice,30,New York,ExtraData`
            const parser = new Csv<{ name: string; age: string; city: string }>(
                csv,
                {
                    strictColumns: true,
                },
            )

            expect(() => parser.read()).toThrowError(
                'Extra cells found in row 2 but strictColumns is enabled',
            )
        })

        it('should error if in strict mode and too few columns in a row', () => {
            const csv = `name,age,city\nAlice,30`
            const parser = new Csv<{ name: string; age: string; city: string }>(
                csv,
                {
                    strictColumns: true,
                },
            )

            expect(() => parser.read()).toThrowError(
                'Not enough cells in row 2 to match headers when strictColumns is enabled',
            )
        })

        it('should parse CSV with custom newline - pipe', () => {
            const csv = `name,age,city|Alice,30,New York|Bob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, { newline: '|' })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should parse CSV with custom newline - multi-character', () => {
            const csv = `name,age,city<EOL>Alice,30,New York<EOL>Bob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, { newline: '<EOL>' })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should stream CSV with custom newline asynchronously', async () => {
            const csv = `name,age,city||Alice,30,New York||Bob,25,Los Angeles`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, { newline: '||' })

            const rows: Array<{ name: string; age: string; city: string }> = []
            for await (const row of parser.streamObjectsAsync()) {
                rows.push(row)
            }

            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })

        it('should handle custom newline with quoted cells', () => {
            const csv = `name,age,city|"Alice",30,"New York"|"Bob",25,"Los Angeles"`
            const parser = new Csv<{
                name: string
                age: string
                city: string
            }>(csv, { newline: '|' })

            const rows = parser.read()
            expect(rows).toEqual([
                { name: 'Alice', age: '30', city: 'New York' },
                { name: 'Bob', age: '25', city: 'Los Angeles' },
            ])
        })
    })

    describe('Byte order mark handling (#51)', () => {
        it('keeps U+FEFF at the start of cells', () => {
            expect(new CsvRow('a,\uFEFFb,"\uFEFFc",d\uFEFFe').read()).toEqual([
                'a',
                '\uFEFFb',
                '\uFEFFc',
                'd\uFEFFe',
            ])
        })

        it('strips a leading BOM by default', () => {
            expect(Csv.parse('\uFEFFa,b\n1,2\n')).toEqual([{ a: '1', b: '2' }])
        })

        it('keeps the BOM when ignoreUtf8Bom is false', () => {
            expect(
                Csv.parse('\uFEFFa,b\n1,2\n', { ignoreUtf8Bom: false }),
            ).toEqual([{ '\uFEFFa': '1', b: '2' }])
        })

        it('only strips a BOM at the very start of the input (async)', async () => {
            async function* gen() {
                yield 'a,b\n'
                yield '\uFEFFx,2\n'
                yield '3,4\n'
            }
            expect(await Csv.parseAsync(gen())).toEqual([
                { a: '\uFEFFx', b: '2' },
                { a: '3', b: '4' },
            ])
        })
    })

    describe('Trailing empty fields (#43)', () => {
        it('keeps a trailing empty cell at end of input', () => {
            expect(new CsvRow('a,b,').read()).toEqual(['a', 'b', ''])
            expect(new CsvRow('x,,').read()).toEqual(['x', '', ''])
            expect(new CsvRow(',').read()).toEqual(['', ''])
        })

        it('keeps a trailing empty cell before a line ending', () => {
            expect(new CsvRow('a,b,\nc').read()).toEqual(['a', 'b', ''])
            expect(new CsvRow('a,b,\r\nc').read()).toEqual(['a', 'b', ''])
        })

        it('keeps trailing empty cells across rows in a Csv', () => {
            const rows = Array.from(new Csv('a,b,\n1,2,\n3,4,'), (r) =>
                r.read(),
            )
            expect(rows).toEqual([
                ['a', 'b', ''],
                ['1', '2', ''],
                ['3', '4', ''],
            ])
        })

        it('round-trips an empty last column through stringify', () => {
            const objects = [{ name: 'Alice', age: '30', city: '' }]
            const csv = [...Csv.stringify(objects)].join('')
            expect(Csv.parse(csv)).toEqual(objects)
        })

        it('does not throw TooFewColumnsError for a trailing empty cell', () => {
            expect(
                Csv.parse('name,age,city\nAlice,30,\n', {
                    strictColumns: true,
                }),
            ).toEqual([{ name: 'Alice', age: '30', city: '' }])
        })

        it('keeps trailing empty cells when parsing asynchronously', async () => {
            const chunks = ['name,age,ci', 'ty\nAlice,30,', '\nBob,25,']
            async function* gen() {
                yield* chunks
            }
            expect(await Csv.parseAsync(gen())).toEqual([
                { name: 'Alice', age: '30', city: '' },
                { name: 'Bob', age: '25', city: '' },
            ])
        })
    })

    describe('Unterminated quoted field at end of input (#48)', () => {
        const inputs = ['a,b\r\n"x,2\r\n', 'a,b\r\n1,"', 'a\r\n"x""']

        async function* gen(input: string) {
            yield input
        }

        it.each(inputs)(
            'throws a descriptive error in sync mode: %j',
            (input) => {
                expect(() => Csv.parse(input)).toThrowError(
                    UnterminatedQuotedFieldError,
                )
                expect(() => Csv.parse(input)).toThrowError(
                    /Unterminated quoted/,
                )
            },
        )

        it.each(inputs)(
            'throws a descriptive error in async mode: %j',
            async (input) => {
                await expect(Csv.parseAsync(gen(input))).rejects.toThrowError(
                    UnterminatedQuotedFieldError,
                )
            },
        )

        it('names the row and stays an EofReachedError', () => {
            expect(() => Csv.parse('a,b\r\n1,"')).toThrowError(/row 2/)
            expect(() => Csv.parse('a,b\r\n1,"')).toThrowError(EofReachedError)
        })

        it('throws for the low-level row API too', () => {
            expect(() => new CsvRow('a,"b').read()).toThrowError(
                UnterminatedQuotedFieldError,
            )
        })
    })

    describe('Async object parsing across buffer refills (#45)', () => {
        function makeCsv(rows: number): string {
            let csv = 'id,name\n'
            for (let i = 0; i < rows; i++) csv += `${i},n${i}\n`
            return csv
        }

        async function* chunksOf(str: string, size: number) {
            const bytes = new TextEncoder().encode(str)
            for (let i = 0; i < bytes.length; i += size) {
                yield bytes.slice(i, i + size)
            }
        }

        it('reads headers once when input exceeds the buffer size', async () => {
            const csv = makeCsv(12000)
            expect(csv.length).toBeGreaterThan(100 * 1024)

            const rows = await Csv.parseAsync(chunksOf(csv, 65536))
            expect(rows.length).toBe(12000)
            expect(rows[0]).toEqual({ id: '0', name: 'n0' })
            expect(rows[11791]).toEqual({ id: '11791', name: 'n11791' })
            expect(rows.at(-1)).toEqual({ id: '11999', name: 'n11999' })
            expect(rows).toEqual(Csv.parse(csv))
        })

        it('does not consume data rows as headers when headers are given', async () => {
            const csv = makeCsv(12000)
            const rows = await Csv.parseAsync(chunksOf(csv, 65536), {
                headers: ['a', 'b'],
            })
            expect(rows.length).toBe(12000)
            expect(rows[11791]).toEqual({ a: '11791', b: 'n11791' })
        })

        it('works with a small maxBufferSize and tiny chunks', async () => {
            const csv = makeCsv(200)
            const parser = new Csv(chunksOf(csv, 7))
            parser.maxBufferSize = 16
            const rows: unknown[] = []
            for await (const row of parser.streamObjectsAsync()) {
                rows.push(row)
            }
            expect(rows.length).toBe(200)
            expect(rows[199]).toEqual({ id: '199', name: 'n199' })
        })

        it('reports correct row numbers in errors after a refill', async () => {
            const csv = makeCsv(300) + '1,2,3\n'
            const parser = new Csv(chunksOf(csv, 50), { strictColumns: true })
            parser.maxBufferSize = 64
            await expect(parser.readAsync()).rejects.toThrowError(/row 302/)
        })
    })

    describe('Quoted cell larger than the buffer, async row API (#49)', () => {
        async function* chunksOf(str: string, size: number) {
            const bytes = new TextEncoder().encode(str)
            for (let i = 0; i < bytes.length; i += size) {
                yield bytes.slice(i, i + size)
            }
        }

        const cell = 'x,y\n'.repeat(37500) // 150,000 chars with separators and newlines
        const input = `h,k\n"${cell}",tail\nnext,row\n`

        it('matches sync parsing when iterating rows asynchronously', async () => {
            const syncRows: string[][] = []
            for (const row of new Csv(input)) syncRows.push(row.read())
            expect(syncRows.length).toBe(3)
            expect(syncRows[1][0].length).toBe(150000)

            const asyncRows: string[][] = []
            for await (const row of new Csv(chunksOf(input, 65536))) {
                asyncRows.push(await row.readAsync())
            }
            expect(asyncRows.length).toBe(3)
            expect(asyncRows[1][0]).toBe(cell)
            expect(asyncRows).toEqual(syncRows)
        })

        it('does not treat a quote in the middle of a large unquoted cell as an opening quote', async () => {
            const big = 'a"b'.repeat(20000)
            const csv = `h,k\n${big},tail\n`
            const rows: string[][] = []
            for await (const row of new Csv(chunksOf(csv, 65536))) {
                rows.push(await row.readAsync())
            }
            expect(rows[1]).toEqual([big, 'tail'])
        })
    })

    describe('Multi-byte UTF-8 in large cells (#50)', () => {
        const encode = (s: string) => new TextEncoder().encode(s)

        it('does not corrupt characters straddling the internal piece boundary', () => {
            const value = 'x' + 'é'.repeat(8000) // 16,001 bytes
            const [cell, other] = new CsvRow(value + ',b').read()
            expect(cell).toBe(value)
            expect(cell.length).toBe(8001)
            expect(other).toBe('b')
        })

        it('handles 3- and 4-byte characters at every alignment', () => {
            for (const ch of ['€', '😀']) {
                for (let pad = 0; pad < 4; pad++) {
                    const value = 'x'.repeat(pad) + ch.repeat(6000)
                    expect(new CsvRow(`${value},b`).read()).toEqual([
                        value,
                        'b',
                    ])
                    expect(new CsvRow(`"${value}",b`).read()).toEqual([
                        value,
                        'b',
                    ])
                }
            }
        })

        it('works for async input split at arbitrary bytes', async () => {
            const value = 'x' + 'é'.repeat(8000)
            const bytes = encode(`${value},b\n`)
            async function* gen() {
                for (let i = 0; i < bytes.length; i += 4097) {
                    yield bytes.slice(i, i + 4097)
                }
            }
            const row = new CsvRow(gen())
            expect(await row.readAsync()).toEqual([value, 'b'])
        })
    })

    describe('Option validation (#53)', () => {
        it('rejects multi-character separators', () => {
            expect(() => new CsvRow('a||b', { separator: '||' })).toThrowError(
                /separator/,
            )
        })

        it('rejects non-ASCII separators', () => {
            expect(() => new CsvRow('a§b', { separator: '§' })).toThrowError(
                /separator/,
            )
        })

        it('rejects multi-character and non-ASCII quote and escape characters', () => {
            expect(() => new Csv('a', { quoteChar: '""' })).toThrowError(
                /quoteChar/,
            )
            expect(() => new Csv('a', { quoteChar: '«' })).toThrowError(
                /quoteChar/,
            )
            expect(() => new Csv('a', { escapeChar: '\\\\' })).toThrowError(
                /escapeChar/,
            )
            expect(() => new Csv('a', { escapeChar: '€' })).toThrowError(
                /escapeChar/,
            )
        })

        it('rejects non-ASCII newlines', () => {
            expect(() => new Csv('a', { newline: '↵' })).toThrowError(/newline/)
        })

        it('still accepts single ASCII characters and multi-character ASCII newlines', () => {
            expect(new CsvRow('a;b', { separator: ';' }).read()).toEqual([
                'a',
                'b',
            ])
            expect(
                Csv.parse('a|b<EOL>1|2', { separator: '|', newline: '<EOL>' }),
            ).toEqual([{ a: '1', b: '2' }])
        })
    })

    describe('Header handling (#54)', () => {
        it('keeps a __proto__ column as an own property', () => {
            const [row] = Csv.parse('__proto__,b\n1,2\n') as any[]
            expect(Object.keys(row)).toEqual(['__proto__', 'b'])
            expect(
                Object.getOwnPropertyDescriptor(row, '__proto__')?.value,
            ).toBe('1')
            expect(row.b).toBe('2')
            // no prototype pollution
            expect(({} as any).b).toBeUndefined()
            expect(Object.getPrototypeOf(row)).toBe(Object.prototype)
        })

        it('keeps a __proto__ column when parsing asynchronously', async () => {
            async function* gen() {
                yield '__proto__,b\n1,2\n'
            }
            const [row] = (await Csv.parseAsync(gen())) as any[]
            expect(
                Object.getOwnPropertyDescriptor(row, '__proto__')?.value,
            ).toBe('1')
        })

        it('uses the last column for duplicate header names (documented behaviour)', () => {
            expect(Csv.parse('a,a\n1,2\n')).toEqual([{ a: '2' }])
        })

        it('converts Boolean shape fields case-insensitively, like readAs', () => {
            const rows = Csv.parse('a\nTRUE\ntrue\nFalse\nyes\n', {
                shape: { a: Boolean },
            })
            expect(rows).toEqual([
                { a: true },
                { a: true },
                { a: false },
                { a: false },
            ])
        })
    })

    describe('Text after a closing quote (#56)', () => {
        it('keeps text after the closing quote in the same field', () => {
            expect(new CsvRow('"x"y,2').read()).toEqual(['xy', '2'])
            expect(new CsvRow('"x" ,2').read()).toEqual(['x ', '2'])
        })

        it('does not change the number of fields', () => {
            expect(Csv.parse('a,b\n"x"y,2\n"p" ,3\n')).toEqual([
                { a: 'xy', b: '2' },
                { a: 'p ', b: '3' },
            ])
        })

        it('treats further quotes after the closing quote literally', () => {
            expect(new CsvRow('"x"y"z,2').read()).toEqual(['xy"z', '2'])
        })

        it('works with a separate escape character', () => {
            expect(
                new CsvRow('"a\\"b"c,2', {
                    escapeChar: '\\',
                    quoteChar: '"',
                }).read(),
            ).toEqual(['a"bc', '2'])
        })

        it('works when parsing asynchronously across chunks', async () => {
            async function* gen() {
                yield 'a,b\n"x'
                yield '"y,2\n"p" '
                yield ',3'
            }
            expect(await Csv.parseAsync(gen())).toEqual([
                { a: 'xy', b: '2' },
                { a: 'p ', b: '3' },
            ])
        })
    })
})
