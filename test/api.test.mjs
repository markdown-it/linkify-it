import { readFileSync } from 'fs'
import assert from 'node:assert'
import { describe, it } from 'node:test'
import { LinkifyIt } from '../src/index.ts'

let lines

describe('links', function () {
  const l = new LinkifyIt({ fuzzyLink: true, fuzzyIP: true, urlAuth: true })

  l.normalize = function () {} // kill normalizer

  lines = readFileSync(new URL('fixtures/links.txt', import.meta.url), 'utf8').split(/\r?\n/g)

  let skipNext = false

  lines.forEach(function (line, idx) {
    if (skipNext) {
      skipNext = false
      return
    }

    line = line.replace(/^%.*/, '')

    const next = (lines[idx + 1] || '').replace(/^%.*/, '')

    if (!line.trim()) { return }

    if (next.trim()) {
      it(`line ${idx + 1}`, function () {
        assert.ok(l.test(`\n${line}\n`), `(link not found in \`\\n${line}\\n\`)`)
        assert.ok(l.test(line), `(link not found in \`${line}\`)`)
        assert.strictEqual(l.match(line)[0].url, next)
      })
      skipNext = true
    } else {
      it(`line ${idx + 1}`, function () {
        assert.ok(l.test(`\n${line}\n`), `(link not found in \`\\n${line}\\n\`)`)
        assert.ok(l.test(line), `(link not found in \`${line}\`)`)
        assert.strictEqual(l.match(line)[0].url, line)
      })
    }
  })
})

describe('not links', function () {
  const l = new LinkifyIt({ fuzzyLink: true, fuzzyIP: true })

  l.normalize = function () {} // kill normalizer

  lines = readFileSync(new URL('fixtures/not_links.txt', import.meta.url), 'utf8').split(/\r?\n/g)

  lines.forEach(function (line, idx) {
    line = line.replace(/^%.*/, '')

    if (!line.trim()) { return }

    it(`line ${idx + 1}`, function () {
      assert.ok(!l.test(line),
        `(should not find link in \`${line}\`, but found \`` +
        `${JSON.stringify((l.match(line) || [])[0])}\`)`)
    })
  })
})

describe('API', function () {
  it('extend tlds', function () {
    const l = new LinkifyIt({ fuzzyLink: true })

    assert.ok(!l.test('google.myroot'))

    l.tlds('myroot', true)

    assert.ok(l.test('google.myroot'))
    assert.ok(!l.test('google.xyz'))

    l.tlds(['xyz'])

    assert.ok(l.test('google.xyz'))
    assert.ok(!l.test('google.myroot'))
  })

  it('add rule with default normalizer', function () {
    const l = new LinkifyIt({ fuzzyLink: true }).add('my:', {
      validate: function (text, pos) {
        const match = /^\/\/[a-z]+/.exec(text.slice(pos))

        return match ? match[0].length : 0
      }
    })

    const match = l.match('google.com. my:// my://asdf!')

    assert.strictEqual(match[0].text, 'google.com')
    assert.strictEqual(match[1].text, 'my://asdf')
  })

  it('add rule with normalizer', function () {
    const l = new LinkifyIt({ fuzzyLink: true }).add('my:', {
      validate: function (text, pos) {
        const match = /^\/\/[a-z]+/.exec(text.slice(pos))

        return match ? match[0].length : 0
      },
      normalize: function (m) {
        m.text = m.text.replace(/^my:\/\//, '').toUpperCase()
        m.url = m.url.toUpperCase()
      }
    })

    const match = l.match('google.com. my:// my://asdf!')

    assert.strictEqual(match[1].text, 'ASDF')
    assert.strictEqual(match[1].url, 'MY://ASDF')
  })

  it('disable rule', function () {
    const l = new LinkifyIt()

    assert.ok(l.test('http://google.com'))
    assert.ok(l.test('foo@bar.com'))
    l.add('http:', null)
    l.add('mailto:', null)
    assert.ok(!l.test('http://google.com'))
    assert.ok(!l.test('foo@bar.com'))
  })

  it('test at position', function () {
    const l = new LinkifyIt()

    assert.ok(l.testSchemaAt('http://google.com', 'http:', 5))
    assert.ok(l.testSchemaAt('http://google.com', 'HTTP:', 5))
    assert.ok(!l.testSchemaAt('http://google.com', 'http:', 6))

    assert.ok(!l.testSchemaAt('http://google.com', 'bad_schema:', 6))
  })

  it('should not scan relative-protocol tails after invalid prefixes', function () {
    const l = new LinkifyIt()
    l.re.get_relative_proto_validator().exec = () => assert.fail('Unexpected relative-protocol scan')

    assert.strictEqual(l.testSchemaAt('://a.bb/path', '//', 3), 0)
    assert.strictEqual(l.testSchemaAt('///a.bb/path', '//', 3), 0)
  })

  it('correct cache value', function () {
    const l = new LinkifyIt({ fuzzyLink: true })

    const match = l.match('.com. http://google.com google.com ftp://google.com')

    assert.strictEqual(match[0].text, 'http://google.com')
    assert.strictEqual(match[1].text, 'google.com')
    assert.strictEqual(match[2].text, 'ftp://google.com')
  })

  it('should exclude Unicode punctuation from domains', function () {
    const l = new LinkifyIt()

    assert.strictEqual(l.match('http://a.com𐄀b.com')[0].text, 'http://a.com')
  })

  it('normalize', function () {
    const l = new LinkifyIt()

    let m = l.match('mailto:foo@bar.com')[0]

    // assert.strictEqual(m.text, 'foo@bar.com');
    assert.strictEqual(m.url, 'mailto:foo@bar.com')

    m = l.match('foo@bar.com')[0]

    // assert.strictEqual(m.text, 'foo@bar.com');
    assert.strictEqual(m.url, 'mailto:foo@bar.com')
  })

  it('test @twitter rule', function () {
    const l = new LinkifyIt()

    const twitter = new RegExp(
      `([a-zA-Z0-9_]){1,15}(?!_)(?=$|${l.re.src_ZPCc})`,
      'y'
    )

    l.add('@', {
      validate: (text, pos) => {
        twitter.lastIndex = pos

        const match = twitter.exec(text)
        if (!match) return 0

        if (pos >= 2 && text[pos - 2] === '@') {
          return 0
        }

        return match[0].length
      },
      normalize: m => {
        m.url = `https://twitter.com/${m.url.replace(/^@/, '')}`
      }
    })

    assert.strictEqual(l.match('hello, @gamajoba_!')[0].text, '@gamajoba_')
    assert.strictEqual(l.match(':@givi')[0].text, '@givi')
    assert.strictEqual(l.match(':@givi')[0].url, 'https://twitter.com/givi')
    assert.ok(!l.test('@@invalid'))
  })

  it('set option: fuzzyLink', function () {
    const l = new LinkifyIt()

    assert.strictEqual(l.test('google.com.'), false)

    l.set({ fuzzyLink: true })

    assert.strictEqual(l.test('google.com.'), true)
    assert.strictEqual(l.match('google.com.')[0].text, 'google.com')
  })

  it('should not recognize a truncated fuzzy domain', function () {
    const l = new LinkifyIt({ fuzzyLink: true })

    assert.strictEqual(l.test(`${'a'.repeat(80)}.example.com`), false)
  })

  it('should preserve surrogate pairs at the fuzzy window boundary', function () {
    const l = new LinkifyIt({ fuzzyLink: true })
    const host = `${'a'.repeat(63)}.com`

    assert.strictEqual(l.match(`𐄀${host}`)?.[0].text, host)
  })

  it('should not scan fuzzy paths inside earlier links', function () {
    const l = new LinkifyIt({ fuzzyLink: true, fuzzyIP: true })
    l.re.get_path_validator().exec = () => assert.fail('Unexpected fuzzy path scan')

    const links = ['mailto:x+a.com/a@b.com', 'mailto:x+1.2.3.4/a@b.com']
    assert.deepStrictEqual(l.match(`${links.join('/')}/`).map(m => m.text), links)
  })

  it('set option: fuzzyEmail', function () {
    const l = new LinkifyIt({ fuzzyEmail: false })

    assert.strictEqual(l.test('foo@bar.com.'), false)

    l.set({ fuzzyEmail: true })

    assert.strictEqual(l.test('foo@bar.com.'), true)
    assert.strictEqual(l.match('foo@bar.com.')[0].text, 'foo@bar.com')
  })

  it('set option: fuzzyIP', function () {
    const l = new LinkifyIt({ fuzzyLink: true })

    assert.strictEqual(l.test('1.1.1.1.'), false)

    l.set({ fuzzyIP: true })

    assert.strictEqual(l.test('1.1.1.1.'), true)
    assert.strictEqual(l.match('1.1.1.1.')[0].text, '1.1.1.1')
    assert.strictEqual(l.test('1.2.3.400'), false)
  })

  it('should not hang in fuzzy mode with sequences of astrals', function () {
    const l = new LinkifyIt()

    l.set({ fuzzyLink: true })

    l.match('😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡😡 .com')
  })

  it('should accept `---` if enabled', function () {
    let l = new LinkifyIt()

    assert.strictEqual(l.match('http://e.com/foo---bar')[0].text, 'http://e.com/foo---bar')
    assert.strictEqual(l.match('text@example.com---foo'), null)

    l = new LinkifyIt({ '---': true })

    assert.strictEqual(l.match('http://e.com/foo---bar')[0].text, 'http://e.com/foo')
    assert.strictEqual(l.match('text@example.com---foo')[0].text, 'text@example.com')

    l.set({ fuzzyLink: true })
    assert.strictEqual(l.match('abc.com---foo.org')[0].text, 'abc.com---foo.org')

    l.set({ fuzzyIP: true })
    assert.deepStrictEqual(
      l.match('a+1.2.3.4---foo.com 1.2.3.4---foo.com').map(m => m.text),
      ['a+1.2.3.4---foo.com', '1.2.3.4']
    )
  })

  it('should find a match at the start', function () {
    const l = new LinkifyIt()

    l.set({ fuzzyLink: true })

    assert.strictEqual(l.matchAtStart('http://google.com 123').text, 'http://google.com')
    assert.ok(!l.matchAtStart('google.com 123'))
    assert.ok(!l.matchAtStart('  http://google.com 123'))
  })

  it('matchAtStart should not interfere with normal match', function () {
    const l = new LinkifyIt()
    let str

    str = 'http://google.com http://google.com'
    assert.ok(l.matchAtStart(str))
    assert.strictEqual(l.match(str).length, 2)

    str = 'aaa http://google.com http://google.com'
    assert.ok(!l.matchAtStart(str))
    assert.strictEqual(l.match(str).length, 2)
  })

  it('should not match incomplete links', function () {
    // regression test for https://github.com/markdown-it/markdown-it/issues/868
    const l = new LinkifyIt()

    assert.ok(!l.matchAtStart('http://'))
    assert.ok(!l.matchAtStart('https://'))
  })
})
