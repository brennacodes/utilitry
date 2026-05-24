#!/usr/bin/env node
'use strict';

// Usage:
//   make-request.js bash <command>
//   make-request.js read <file_path>
//   make-request.js write <file_path>
//   make-request.js edit <file_path>
//   make-request.js notify <message> <title>

const kind = process.argv[2];
const arg1 = process.argv[3] || '';
const arg2 = process.argv[4] || '';

let payload;
switch (kind) {
  case 'bash':
    payload = { tool_name: 'Bash', tool_input: { command: arg1 } };
    break;
  case 'read':
    payload = { tool_name: 'Read', tool_input: { file_path: arg1 } };
    break;
  case 'write':
    payload = { tool_name: 'Write', tool_input: { file_path: arg1 } };
    break;
  case 'edit':
    payload = { tool_name: 'Edit', tool_input: { file_path: arg1 } };
    break;
  case 'notify':
    payload = { message: arg1, title: arg2 };
    break;
  default:
    process.stderr.write('make-request.js: unknown kind: ' + kind + '\n');
    process.exit(2);
}

process.stdout.write(JSON.stringify(payload));
