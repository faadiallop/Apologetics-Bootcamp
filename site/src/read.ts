// A query that reads one row, with what its row is read as. A page reads it by itself; a turn reads its own together, in
// one batch (blueprint #554, D1).
export interface Read<T> {
  statement: D1PreparedStatement;
  from: (row: unknown) => T;
}

export const readOne = async <T>(read: Read<T>): Promise<T> => read.from(await read.statement.first());
