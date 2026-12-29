$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

try {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class CoreFlowRawPrinter {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public class DocInfo {
        [MarshalAs(UnmanagedType.LPWStr)] public string Name;
        [MarshalAs(UnmanagedType.LPWStr)] public string OutputFile;
        [MarshalAs(UnmanagedType.LPWStr)] public string DataType;
    }

    [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool OpenPrinter(string name, out IntPtr printer, IntPtr defaults);
    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern int StartDocPrinter(IntPtr printer, int level, [In] DocInfo info);
    [DllImport("winspool.drv", EntryPoint = "WritePrinter", SetLastError = true)]
    private static extern bool WritePrinter(IntPtr printer, byte[] data, int count, out int written);
    [DllImport("winspool.drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
    private static extern bool EndDocPrinter(IntPtr printer);
    [DllImport("winspool.drv", EntryPoint = "ClosePrinter", SetLastError = true)]
    private static extern bool ClosePrinter(IntPtr printer);

    public static void Send(string name, byte[] data) {
        IntPtr printer;
        if (!OpenPrinter(name, out printer, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
        bool started = false;
        try {
            var info = new DocInfo { Name = "CoreFlow PDV - Comprovante", DataType = "RAW" };
            if (StartDocPrinter(printer, 1, info) == 0) throw new Win32Exception(Marshal.GetLastWin32Error());
            started = true;
            int written;
            if (!WritePrinter(printer, data, data.Length, out written)) throw new Win32Exception(Marshal.GetLastWin32Error());
            if (written != data.Length) throw new Exception("O spooler recebeu apenas parte do comprovante.");
        } finally {
            if (started) EndDocPrinter(printer);
            ClosePrinter(printer);
        }
    }
}
'@
    [Console]::Out.WriteLine('{"type":"ready"}')
} catch {
    [Console]::Out.WriteLine((@{ type = 'error'; error = $_.Exception.Message } | ConvertTo-Json -Compress))
    exit 1
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $id = 0
    try {
        $job = $line | ConvertFrom-Json
        $id = [int]$job.id
        $bytes = [Convert]::FromBase64String([string]$job.bytes)
        [CoreFlowRawPrinter]::Send([string]$job.printerName, $bytes)
        [Console]::Out.WriteLine((@{ id = $id; ok = $true } | ConvertTo-Json -Compress))
    } catch {
        [Console]::Out.WriteLine((@{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress))
    }
}
