// Build: csc /nologo /target:winexe /out:PortraitStudioHost.exe Launcher.cs
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Threading;
using System.Security.Cryptography;
using System.Text;

internal static class Launcher
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(IntPtr job, int informationClass, IntPtr information, uint length);
    [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    [StructLayout(LayoutKind.Sequential)] private struct BasicLimit { public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass; }
    [StructLayout(LayoutKind.Sequential)] private struct IoCounters { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
    [StructLayout(LayoutKind.Sequential)] private struct ExtendedLimit { public BasicLimit BasicLimitInformation; public IoCounters IoInfo; public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed; }
    private static IntPtr CreateLifetimeJob()
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) throw new IOException("Cannot create host lifetime boundary.");
        ExtendedLimit limits = new ExtendedLimit(); limits.BasicLimitInformation.LimitFlags = 0x2000; // KILL_ON_JOB_CLOSE
        int size = Marshal.SizeOf(typeof(ExtendedLimit)); IntPtr data = Marshal.AllocHGlobal(size);
        try { Marshal.StructureToPtr(limits, data, false); if (!SetInformationJobObject(job, 9, data, (uint)size)) { CloseHandle(job); throw new IOException("Cannot set host lifetime boundary."); } }
        finally { Marshal.FreeHGlobal(data); }
        return job;
    }
    private static void Forward(Stream source, Stream destination)
    {
        byte[] buffer = new byte[65536]; int count;
        while ((count = source.Read(buffer, 0, buffer.Length)) > 0) { destination.Write(buffer, 0, count); destination.Flush(); }
    }
    [STAThread]
    private static int Main(string[] args)
    {
        IntPtr job = IntPtr.Zero; Mutex mutex = null; bool held = false;
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string extensionId = File.ReadAllText(Path.Combine(root, "extension-id.txt")).Trim();
            if (!Regex.IsMatch(extensionId, "^[a-p]{32}$") || args.Length < 1 || args[0] != "chrome-extension://" + extensionId + "/") return 2;
            string node = File.ReadAllText(Path.Combine(root, "node-path.txt")).Trim();
            string host = Path.Combine(root, "host.cjs");
            if (!Path.IsPathRooted(node) || !File.Exists(node) || !File.Exists(host) || node.IndexOf('"') >= 0 || host.IndexOf('"') >= 0) return 2;
            string profile = Environment.GetEnvironmentVariable("USERPROFILE") ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string mutexHash;
            using (SHA256 hash = SHA256.Create()) mutexHash = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(profile).ToLowerInvariant()))).Replace("-", "");
            mutex = new Mutex(false, "Local\\PortraitStudio-" + mutexHash);
            try { held = mutex.WaitOne(0); } catch (AbandonedMutexException) { held = true; }
            if (!held) return 5;
            job = CreateLifetimeJob();
            ProcessStartInfo start = new ProcessStartInfo(node, "\"" + host + "\"");
            start.UseShellExecute = false; start.CreateNoWindow = true; start.WindowStyle = ProcessWindowStyle.Hidden;
            start.RedirectStandardInput = true; start.RedirectStandardOutput = true; start.RedirectStandardError = true; start.WorkingDirectory = root;
            // A running Chrome process can have an older environment than the user's saved settings.
            if (String.IsNullOrWhiteSpace(start.EnvironmentVariables["EVOLINK_API_KEY"]))
            {
                string key = Environment.GetEnvironmentVariable("EVOLINK_API_KEY", EnvironmentVariableTarget.User);
                if (String.IsNullOrWhiteSpace(key)) key = Environment.GetEnvironmentVariable("EVOLINK_API_KEY", EnvironmentVariableTarget.Machine);
                if (!String.IsNullOrWhiteSpace(key)) start.EnvironmentVariables["EVOLINK_API_KEY"] = key;
            }
            start.EnvironmentVariables["PORTRAIT_STUDIO_MUTEX_HELD"] = "1";
            using (Process child = Process.Start(start))
            {
                if (!AssignProcessToJobObject(job, child.Handle)) { try { child.Kill(); } catch { } return 3; }
                Task.Factory.StartNew(delegate {
                    try { Forward(Console.OpenStandardInput(), child.StandardInput.BaseStream); }
                    catch { }
                    finally { try { child.StandardInput.Close(); if (!child.WaitForExit(10000)) child.Kill(); } catch { } }
                });
                Task.Factory.StartNew(delegate { try { child.StandardError.BaseStream.CopyTo(Stream.Null); } catch { } });
                Forward(child.StandardOutput.BaseStream, Console.OpenStandardOutput());
                if (!child.WaitForExit(10000)) { child.Kill(); return 4; }
                return child.ExitCode;
            }
        }
        catch { return 1; }
        finally { if (job != IntPtr.Zero) CloseHandle(job); if (held && mutex != null) mutex.ReleaseMutex(); if (mutex != null) mutex.Close(); }
    }
}
