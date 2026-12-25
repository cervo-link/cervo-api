import { describe, expect, it } from 'vitest'
import { defineAbilitiesFor } from './abilities'

describe('defineAbilitiesFor', () => {
  // role, action, subject, allowed
  it.each([
    ['owner', 'read', 'Link', true],
    ['owner', 'manage', 'Link', true],
    ['owner', 'update', 'Workspace', true],
    ['owner', 'delete', 'Workspace', true],
    ['owner', 'manage', 'Member', true],
    ['editor', 'read', 'Workspace', true],
    ['editor', 'read', 'Link', true],
    ['editor', 'manage', 'Link', true],
    ['editor', 'update', 'Workspace', false],
    ['editor', 'delete', 'Workspace', false],
    ['editor', 'manage', 'Member', false],
    ['viewer', 'read', 'Workspace', true],
    ['viewer', 'read', 'Link', true],
    ['viewer', 'manage', 'Link', false],
    ['viewer', 'update', 'Workspace', false],
    ['viewer', 'manage', 'Member', false],
    [null, 'read', 'Workspace', false],
    [null, 'read', 'Link', false],
  ] as const)('%s %s %s: %s', (role, action, subject, allowed) => {
    expect(defineAbilitiesFor(role).can(action, subject)).toBe(allowed)
  })
})
