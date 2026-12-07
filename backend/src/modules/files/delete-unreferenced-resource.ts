/** Let database foreign keys arbitrate concurrent references before deleting blobs. */
export async function deleteUnreferencedResource(
  deleteRecord: () => Promise<boolean>,
  deleteObjects: () => Promise<void>,
): Promise<boolean> {
  try {
    if (!(await deleteRecord())) return false;
  } catch (error: unknown) {
    const failure = error as { code?: string; driverError?: { code?: string } } | null;
    if (failure?.code === '23503' || failure?.driverError?.code === '23503') return false;
    throw error;
  }
  await deleteObjects();
  return true;
}
