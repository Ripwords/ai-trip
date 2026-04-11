export function useConfirm() {
  async function confirm(opts: {
    title: string
    message: string
    confirmText?: string
    cancelText?: string
    destructive?: boolean
  }): Promise<boolean> {
    // Dynamic import to avoid SSR issues
    const { actionSheetController } = await import("@ionic/vue")

    const actionSheet = await actionSheetController.create({
      header: opts.title,
      subHeader: opts.message,
      buttons: [
        {
          text: opts.confirmText || "Confirm",
          role: opts.destructive ? "destructive" : undefined,
          handler: () => true,
        },
        {
          text: opts.cancelText || "Cancel",
          role: "cancel",
        },
      ],
    })

    await actionSheet.present()
    const { role } = await actionSheet.onDidDismiss()
    return role !== "cancel" && role !== "backdrop"
  }

  return { confirm }
}
