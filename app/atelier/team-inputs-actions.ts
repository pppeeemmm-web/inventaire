'use server'

// Bootstrap reads for the Fil's « À décider » section (team_inputs.sql; phone `/hub/fil`, desk Overview column): the
// list and its count, asked of the database each time the section mounts or after a decision. Admin only (both reads
// check): null / `admin_only` for anyone else.
import { readWaitingCount, readWaitingInputs, type WaitingCount, type WaitingList } from '@/lib/journal/team-inputs'

export async function countWaitingInputs(): Promise<WaitingCount | null> {
  return readWaitingCount()
}

export async function listWaitingInputs(): Promise<WaitingList | { error: string }> {
  return readWaitingInputs()
}
