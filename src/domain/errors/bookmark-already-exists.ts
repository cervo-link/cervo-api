import { DomainError } from './domain-error'

export class BookmarkAlreadyExists extends DomainError {
  constructor() {
    super('This link is already saved in this workspace', 409)
  }
}
