#!/usr/bin/env node
// syntax-course: the course core from a terminal. The same commands become the MCP's tools later.
//
//   syntax-course new <id> "<Name>"          print a new course with one text lesson (save it as <id>.syntax)
//   syntax-course check <file>               list every problem, exit 1 if there are any
//   syntax-course work <file>                work out every keypad and tiles page, write the file back
//   syntax-course apply <file> <ops.json>    apply operations, write the file back, print the undo
//   syntax-course ops                        list the operations and their arguments
//   syntax-course schema                     print the course format as JSON Schema
//   syntax-course kinds                      print the reference for every kind
import { readFileSync, writeFileSync } from 'node:fs'
import { checkCourse } from './check.js'
import { newCourse, type CourseDoc } from './doc.js'
import { courseKinds } from './parts/index.js'
import { applyOps, listOps, type OpCall } from './ops.js'
import { courseJsonSchema, kindReference } from './schema.js'
import { upgradeCourse } from './upgrade.js'

const kinds = courseKinds()
const USAGE = `Usage:
  syntax-course new <id> "<Name>"
  syntax-course check <file>
  syntax-course work <file>
  syntax-course apply <file> <ops.json>
  syntax-course ops | schema | kinds`

function readJson(file: string, what: string): unknown {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    fail(`Could not read the ${what} "${file}": ${(error as Error).message}`)
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    fail(`The ${what} "${file}" is not valid JSON: ${(error as Error).message}`)
  }
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

const [command, ...args] = process.argv.slice(2)

switch (command) {
  case 'new': {
    const [id, name] = args
    if (!id || !name) fail(`new needs an id and a name.\n${USAGE}`)
    const course: CourseDoc = {
      ...newCourse(id, name),
      lessons: [{ id: 'first-lesson', name: 'First Lesson', pages: [{ id: 'intro', kind: 'text', input: { body: 'Write the first idea here.' } }] }],
    }
    const result = checkCourse(course, kinds)
    if (!result.ok) fail(result.problems.map(p => `${p.at}: ${p.message}`).join('\n'))
    process.stdout.write(`${JSON.stringify(course, null, 2)}\n`)
    break
  }
  case 'check': {
    const [file] = args
    if (!file) fail(`check needs a file.\n${USAGE}`)
    const upgraded = upgradeCourse(readJson(file, 'course'))
    for (const note of upgraded.notes) process.stdout.write(`  upgraded: ${note}\n`)
    const result = checkCourse(upgraded.input, kinds)
    if (result.ok) {
      process.stdout.write(`${file}: no problems. ${result.course.lessons.length} ${result.course.lessons.length === 1 ? "lesson" : "lessons"}.\n`)
    } else {
      process.stdout.write(`${file}: ${result.problems.length} ${result.problems.length === 1 ? 'problem' : 'problems'}\n`)
      for (const problem of result.problems) process.stdout.write(`  ${problem.at}: ${problem.message}\n`)
      process.exit(1)
    }
    break
  }
  case 'work': {
    const [file] = args
    if (!file) fail(`work needs a file.\n${USAGE}`)
    // The maths library loads only for this command.
    const { workCourse } = await import('./work/index.js')
    const upgraded = upgradeCourse(readJson(file, 'course'))
    const result = workCourse(upgraded.input)
    if (result.problems.length > 0) {
      process.stdout.write(`${file}: ${result.problems.length} ${result.problems.length === 1 ? 'question needs' : 'questions need'} changing before ${result.problems.length === 1 ? 'it' : 'they'} can be worked out\n`)
      for (const problem of result.problems) process.stdout.write(`  ${problem.at}: ${problem.message}\n`)
      process.exit(1)
    }
    const checked = checkCourse(result.course, kinds)
    if (!checked.ok) {
      process.stdout.write(`${file}: worked out, but ${checked.problems.length} ${checked.problems.length === 1 ? 'problem remains' : 'problems remain'}\n`)
      for (const problem of checked.problems) process.stdout.write(`  ${problem.at}: ${problem.message}\n`)
      process.exit(1)
    }
    writeFileSync(file, `${JSON.stringify(checked.course, null, 2)}\n`)
    process.stdout.write(`${file}: worked out ${result.worked} ${result.worked === 1 ? 'question' : 'questions'}. No problems.\n`)
    break
  }
  case 'apply': {
    const [file, opsFile] = args
    if (!file || !opsFile) fail(`apply needs a course file and an operations file.\n${USAGE}`)
    const upgraded = upgradeCourse(readJson(file, 'course'))
    const checked = checkCourse(upgraded.input, kinds)
    const course = checked.ok ? checked.course : (upgraded.input as CourseDoc)
    const calls = readJson(opsFile, 'operations')
    if (!Array.isArray(calls)) fail('The operations file must be a JSON list of {"op", "args"}.')
    const result = applyOps(course, calls as OpCall[], kinds)
    if (!result.ok) fail(result.fix)
    writeFileSync(file, `${JSON.stringify(result.course, null, 2)}\n`)
    process.stdout.write(`Applied ${result.applied} ${result.applied === 1 ? 'operation' : 'operations'} to ${file}.\nUndo: ${JSON.stringify(result.undo)}\n`)
    break
  }
  case 'ops':
    process.stdout.write(`${JSON.stringify(listOps(), null, 2)}\n`)
    break
  case 'schema':
    process.stdout.write(`${JSON.stringify(courseJsonSchema(kinds), null, 2)}\n`)
    break
  case 'kinds':
    process.stdout.write(`${kindReference(kinds)}\n`)
    break
  default:
    fail(command ? `There is no command "${command}".\n${USAGE}` : USAGE)
}
