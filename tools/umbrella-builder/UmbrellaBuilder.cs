using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;

namespace UmbrellaBuilder
{
    internal sealed class BuilderSettings
    {
        public string SourceDir { get; set; }
        public string DepotTools { get; set; }
        public string PatchPath { get; set; }
        public string OutDir { get; set; }
        public string BuildArgs { get; set; }
        public bool ApplyPatch { get; set; }
        public bool GenerateGn { get; set; }

        public BuilderSettings()
        {
            SourceDir = "";
            DepotTools = "";
            PatchPath = "";
            OutDir = @"out\Default";
            BuildArgs = BuilderLogic.DefaultArgsText;
            ApplyPatch = true;
            GenerateGn = true;
        }
    }

    internal sealed class BuildPlan
    {
        public string SourceDir;
        public string OutDir;
        public string PatchPath;
        public string DepotTools;
        public string Git;
        public string PatchTool;
        public string Autoninja;
        public string Ninja;
        public string Gn;
        public string Python;
        public string ArgsText;
        public bool ApplyPatch;
        public bool GenerateGn;
        public bool PatchApplied;
        public bool ArgsExists;
        public bool BuildNinjaExists;
        public int PatchMarkers;
        public List<string> Errors = new List<string>();
        public List<string> Warnings = new List<string>();

        public bool Ok
        {
            get { return Errors.Count == 0; }
        }

        public string CompileTool
        {
            get { return Autoninja != null ? Autoninja : Ninja; }
        }
    }

    internal sealed class ProcessResult
    {
        public int ExitCode;
        public bool Started;
        public string Output = "";
        public string Error = "";
    }

    internal static class ProcessRunner
    {
        private static readonly object Gate = new object();
        private static Process current;

        public static void KillCurrent()
        {
            Process process;
            lock (Gate)
            {
                process = current;
            }
            if (process == null)
            {
                return;
            }
            try
            {
                ProcessStartInfo info = new ProcessStartInfo("taskkill.exe", "/PID " + process.Id + " /T /F");
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(info);
            }
            catch
            {
                // The process may have exited between the check and taskkill.
            }
        }

        public static ProcessResult Run(string fileName, string arguments, string workingDirectory,
            IDictionary<string, string> environment, Action<string> onLine)
        {
            ProcessResult result = new ProcessResult();
            StringBuilder captured = new StringBuilder();
            Process process = null;
            try
            {
                ProcessStartInfo info = new ProcessStartInfo();
                info.FileName = fileName;
                info.Arguments = arguments;
                info.WorkingDirectory = string.IsNullOrEmpty(workingDirectory)
                    ? Environment.CurrentDirectory : workingDirectory;
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.WindowStyle = ProcessWindowStyle.Hidden;
                info.RedirectStandardOutput = true;
                info.RedirectStandardError = true;
                info.StandardOutputEncoding = Encoding.UTF8;
                info.StandardErrorEncoding = Encoding.UTF8;
                if (environment != null)
                {
                    foreach (KeyValuePair<string, string> pair in environment)
                    {
                        info.EnvironmentVariables[pair.Key] = pair.Value;
                    }
                }

                process = new Process();
                process.StartInfo = info;
                process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    captured.AppendLine(e.Data);
                    if (onLine != null) onLine(e.Data);
                };
                process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    captured.AppendLine(e.Data);
                    if (onLine != null) onLine(e.Data);
                };

                if (!process.Start())
                {
                    result.Error = "Avvio del processo non riuscito.";
                    result.ExitCode = -1;
                    return result;
                }
                lock (Gate)
                {
                    current = process;
                }
                result.Started = true;
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                process.WaitForExit();
                process.WaitForExit(2000);
                result.ExitCode = process.ExitCode;
                result.Output = captured.ToString();
            }
            catch (Exception error)
            {
                result.Error = error.Message;
                result.ExitCode = -1;
                if (captured.Length > 0) result.Output = captured.ToString();
            }
            finally
            {
                lock (Gate)
                {
                    if (current == process) current = null;
                }
                if (process != null) process.Dispose();
            }
            return result;
        }
    }

    internal static class BuilderLogic
    {
        public const string DefaultArgsText =
            "is_debug = false\n" +
            "is_component_build = false\n" +
            "symbol_level = 1\n" +
            "blink_symbol_level = 0\n" +
            "enable_nacl = false\n" +
            "target_cpu = \"x64\"\n";

        public static string Quote(string value)
        {
            return "\"" + (value ?? "").Replace("\"", "\\\"") + "\"";
        }

        public static string DefaultPatchPath()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string repoPatch = Path.GetFullPath(Path.Combine(baseDir, "..", "..", "chromium", "umbrella-settings.patch"));
            if (File.Exists(repoPatch)) return repoPatch;
            string localPatch = Path.Combine(baseDir, "umbrella-settings.patch");
            if (File.Exists(localPatch)) return localPatch;
            return repoPatch;
        }

        public static bool IsChromiumSource(string path)
        {
            if (string.IsNullOrEmpty(path)) return false;
            string privacy = Path.Combine(path, "chrome", "browser", "resources", "settings", "privacy_page", "privacy_page.html");
            string build = Path.Combine(path, "BUILD.gn");
            return File.Exists(privacy) && File.Exists(build) && Directory.Exists(Path.Combine(path, "build"));
        }

        public static string NormalizeSource(string path)
        {
            if (string.IsNullOrEmpty(path)) return "";
            string full;
            try { full = Path.GetFullPath(path.Trim()); }
            catch { return path.Trim(); }
            if (IsChromiumSource(full)) return full;
            string nested = Path.Combine(full, "src");
            if (IsChromiumSource(nested)) return nested;
            nested = Path.Combine(full, "build", "src");
            if (IsChromiumSource(nested)) return nested;
            return full;
        }

        public static bool LooksLikeUmbrellaUi(string path)
        {
            if (string.IsNullOrEmpty(path)) return false;
            return File.Exists(Path.Combine(path, "pages", "panel.tsx")) &&
                   File.Exists(Path.Combine(path, "bridge.ts"));
        }

        public static string FindDepotTools(string sourceDir)
        {
            List<string> candidates = new List<string>();
            string fromEnvironment = Environment.GetEnvironmentVariable("DEPOT_TOOLS") ?? "";
            if (fromEnvironment.Length > 0) candidates.Add(fromEnvironment);
            candidates.Add(@"C:\depot_tools");
            string profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            candidates.Add(Path.Combine(profile, "depot_tools"));
            candidates.Add(Path.Combine(profile, "Desktop", "depot_tools"));
            if (!string.IsNullOrEmpty(sourceDir))
            {
                candidates.Add(Path.Combine(sourceDir, "..", "..", "depot_tools"));
                candidates.Add(Path.Combine(sourceDir, "..", "depot_tools"));
                candidates.Add(Path.Combine(sourceDir, "..", "..", "..", "depot_tools"));
            }
            foreach (string candidate in candidates)
            {
                try
                {
                    string full = Path.GetFullPath(candidate);
                    if (File.Exists(Path.Combine(full, "autoninja.bat"))) return full;
                }
                catch
                {
                    // Ignore malformed candidates.
                }
            }
            return "";
        }

        public static string SuggestChromiumSource()
        {
            List<string> candidates = new List<string>();
            candidates.Add(@"C:\chromium\src");
            candidates.Add(@"C:\src");
            candidates.Add(@"C:\ungoogled-chromium\build\src");
            string profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            candidates.Add(Path.Combine(profile, "chromium", "src"));
            candidates.Add(Path.Combine(profile, "Desktop", "chromium", "src"));
            candidates.Add(Path.Combine(profile, "Desktop", "ungoogled-chromium-windows", "build", "src"));
            foreach (string candidate in candidates)
            {
                if (IsChromiumSource(candidate)) return candidate;
            }
            try
            {
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
                foreach (string directory in Directory.GetDirectories(desktop))
                {
                    string direct = Path.Combine(directory, "src");
                    if (IsChromiumSource(direct)) return direct;
                    string nested = Path.Combine(directory, "build", "src");
                    if (IsChromiumSource(nested)) return nested;
                }
            }
            catch
            {
                // Desktop scanning is only a suggestion.
            }
            return "";
        }

        public static string FindInPath(string fileName)
        {
            string path = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] parts = path.Split(';');
            foreach (string part in parts)
            {
                string directory = part.Trim().Trim('"');
                if (directory.Length == 0) continue;
                try
                {
                    string candidate = Path.Combine(directory, fileName);
                    if (File.Exists(candidate)) return candidate;
                }
                catch
                {
                    // Ignore malformed PATH entries.
                }
            }
            return null;
        }

        private static string FindTool(string depotTools, string[] names, string sourceDir, string sourceRelative)
        {
            if (!string.IsNullOrEmpty(depotTools))
            {
                foreach (string name in names)
                {
                    string candidate = Path.Combine(depotTools, name);
                    if (File.Exists(candidate)) return candidate;
                }
            }
            foreach (string name in names)
            {
                string candidate = FindInPath(name);
                if (candidate != null) return candidate;
            }
            if (!string.IsNullOrEmpty(sourceRelative))
            {
                string candidate = Path.Combine(sourceDir, sourceRelative);
                if (File.Exists(candidate)) return candidate;
            }
            return null;
        }

        public static int PatchMarkers(string sourceDir)
        {
            try
            {
                string privacy = Path.Combine(sourceDir, "chrome", "browser", "resources", "settings", "privacy_page", "privacy_page.html");
                string settings = Path.Combine(sourceDir, "chrome", "browser", "ui", "webui", "settings", "settings_ui.cc");
                bool privacyApplied = File.Exists(privacy) && File.ReadAllText(privacy).Contains("page-title=\"Umbrella\"");
                bool settingsApplied = File.Exists(settings) && File.ReadAllText(settings).Contains("47821");
                if (privacyApplied && settingsApplied) return 2;
                if (privacyApplied || settingsApplied) return 1;
                return 0;
            }
            catch
            {
                return 0;
            }
        }

        public static bool VisualStudioInstalled(out string installation)
        {
            installation = "";
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string vswhere = Path.Combine(programFilesX86, "Microsoft Visual Studio", "Installer", "vswhere.exe");
            if (!File.Exists(vswhere))
            {
                return false;
            }
            ProcessResult result = ProcessRunner.Run(vswhere,
                "-latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath",
                null, null, null);
            installation = (result.Output ?? "").Trim();
            return result.ExitCode == 0 && installation.Length > 0;
        }

        public static BuildPlan CreatePlan(BuilderSettings settings, bool deepCheck)
        {
            BuildPlan plan = new BuildPlan();
            plan.ApplyPatch = settings.ApplyPatch;
            plan.GenerateGn = settings.GenerateGn;
            plan.ArgsText = string.IsNullOrEmpty(settings.BuildArgs) ? DefaultArgsText : settings.BuildArgs;
            try
            {
                plan.PatchPath = string.IsNullOrEmpty(settings.PatchPath) ? DefaultPatchPath() : Path.GetFullPath(settings.PatchPath);
            }
            catch (Exception error)
            {
                plan.PatchPath = settings.PatchPath;
                plan.Errors.Add("Percorso della patch non valido: " + error.Message);
            }
            plan.DepotTools = (settings.DepotTools ?? "").Trim();
            plan.SourceDir = NormalizeSource(settings.SourceDir);
            if (plan.DepotTools.Length == 0)
            {
                plan.DepotTools = FindDepotTools(plan.SourceDir);
            }

            if (string.IsNullOrEmpty(settings.SourceDir) || plan.SourceDir.Length == 0)
            {
                plan.Errors.Add("Scegli la cartella del sorgente Chromium (quella che contiene chrome/, build/ e BUILD.gn).");
            }
            else if (!IsChromiumSource(plan.SourceDir))
            {
                if (LooksLikeUmbrellaUi(plan.SourceDir))
                {
                    plan.Errors.Add("Questa è la cartella src dell'interfaccia Umbrella (React), non il sorgente Chromium. Seleziona la cartella src del checkout Chromium: deve contenere chrome/, build/ e BUILD.gn (di solito ...\\ungoogled-chromium-windows\\build\\src).");
                }
                else
                {
                    plan.Errors.Add("Sorgente non valido: manca chrome/browser/resources/settings/privacy_page/privacy_page.html, BUILD.gn o build/. Seleziona la cartella src di Chromium, non una cartella di progetto qualsiasi.");
                }
                string suggestion = SuggestChromiumSource();
                if (suggestion.Length > 0) plan.Warnings.Add("Possibile checkout Chromium trovato in: " + suggestion);
            }

            string outDir = string.IsNullOrEmpty(settings.OutDir) ? @"out\Default" : settings.OutDir.Trim();
            try
            {
                plan.OutDir = Path.IsPathRooted(outDir) ? Path.GetFullPath(outDir) : Path.GetFullPath(Path.Combine(plan.SourceDir, outDir));
            }
            catch (Exception error)
            {
                plan.OutDir = outDir;
                plan.Errors.Add("Cartella di build non valida: " + error.Message);
            }

            if (!string.IsNullOrEmpty(plan.DepotTools))
            {
                string nestedDepot = Path.Combine(plan.DepotTools, "depot_tools");
                if (File.Exists(Path.Combine(nestedDepot, "autoninja.bat"))) plan.DepotTools = nestedDepot;
                if (!Directory.Exists(plan.DepotTools))
                {
                    plan.Warnings.Add("La cartella depot_tools indicata non esiste: " + plan.DepotTools);
                }
            }

            plan.Git = FindInPath("git.exe");
            plan.PatchTool = FindInPath("patch.exe");
            plan.Python = FindInPath("python.exe");
            plan.Autoninja = FindTool(plan.DepotTools, new string[] { "autoninja.bat", "autoninja" }, plan.SourceDir, "autoninja.bat");
            plan.Ninja = FindTool(plan.DepotTools, new string[] { "ninja.exe" }, plan.SourceDir, Path.Combine("third_party", "ninja", "ninja.exe"));
            plan.Gn = FindTool(plan.DepotTools, new string[] { "gn.bat", "gn.exe" }, plan.SourceDir, Path.Combine("buildtools", "win", "gn.exe"));

            plan.PatchMarkers = PatchMarkers(plan.SourceDir);
            plan.PatchApplied = plan.PatchMarkers == 2;
            if (plan.PatchMarkers == 1)
            {
                plan.Errors.Add("La patch Umbrella è applicata solo in parte: ripristina i due file (privacy_page.html e settings_ui.cc) e riprova.");
            }
            if (!File.Exists(plan.PatchPath) && !plan.PatchApplied)
            {
                plan.Errors.Add("Patch non trovata: " + plan.PatchPath);
            }
            if (plan.ApplyPatch && !plan.PatchApplied && plan.Git == null && plan.PatchTool == null)
            {
                plan.Errors.Add("Serve git oppure patch.exe per applicare la patch.");
            }

            plan.ArgsExists = File.Exists(Path.Combine(plan.OutDir, "args.gn"));
            plan.BuildNinjaExists = File.Exists(Path.Combine(plan.OutDir, "build.ninja"));

            if (plan.CompileTool == null)
            {
                plan.Errors.Add("Non trovo autoninja (depot_tools) né ninja.exe. Indica la cartella depot_tools o aggiungila al PATH.");
            }
            if (!plan.ArgsExists && !plan.BuildNinjaExists)
            {
                if (plan.GenerateGn)
                {
                    plan.Warnings.Add("args.gn non esiste: verrà creato con i valori del campo Argomenti GN.");
                    if (plan.Gn == null)
                    {
                        plan.Errors.Add("args.gn non esiste e non trovo gn. Indica depot_tools o buildtools\\win\\gn.exe.");
                    }
                }
                else
                {
                    plan.Warnings.Add("args.gn non esiste e la generazione GN è disattivata: la build potrebbe non partire.");
                }
            }
            if (!plan.ArgsExists && plan.BuildNinjaExists)
            {
                plan.Warnings.Add("build.ninja esiste ma args.gn no: verrà usata la configurazione già presente.");
            }
            if (plan.Python == null)
            {
                plan.Warnings.Add("python.exe non è nel PATH: gn/autoninja potrebbero non trovarlo.");
            }

            if (deepCheck)
            {
                string vsPath;
                if (!VisualStudioInstalled(out vsPath))
                {
                    plan.Warnings.Add("Visual Studio con C++ non rilevato da vswhere: controlla che i workload C++ e Windows SDK siano installati.");
                }
                try
                {
                    string root = Path.GetPathRoot(plan.SourceDir);
                    DriveInfo drive = new DriveInfo(root);
                    double freeGb = drive.AvailableFreeSpace / 1073741824.0;
                    if (freeGb < 20.0)
                    {
                        plan.Warnings.Add(string.Format("Spazio libero basso su {0}: {1:F1} GB. Una build Chromium richiede molto spazio.", root, freeGb));
                    }
                }
                catch
                {
                    // Disk information is best effort.
                }
            }

            return plan;
        }

        public static bool EnsurePatch(BuildPlan plan, Action<string> log, out string error)
        {
            error = null;
            if (plan.PatchApplied)
            {
                log("Patch Umbrella già applicata: nessuna modifica.");
                return true;
            }
            if (!plan.ApplyPatch)
            {
                log("Applicazione della patch disattivata: la build userà il sorgente così com'è.");
                return true;
            }
            if (!File.Exists(plan.PatchPath))
            {
                error = "Patch non trovata: " + plan.PatchPath;
                return false;
            }

            if (plan.Git != null)
            {
                log("git apply --check ...");
                ProcessResult check = ProcessRunner.Run(plan.Git,
                    "apply --check --whitespace=nowarn " + Quote(plan.PatchPath), plan.SourceDir, null, null);
                if (check.ExitCode == 0)
                {
                    ProcessResult apply = ProcessRunner.Run(plan.Git,
                        "apply --whitespace=nowarn " + Quote(plan.PatchPath), plan.SourceDir, null,
                        delegate(string line) { log(line); });
                    if (apply.ExitCode == 0 && PatchMarkers(plan.SourceDir) == 2)
                    {
                        log("Patch Umbrella applicata con git.");
                        return true;
                    }
                    log("git apply non ha completato la patch: " + LastLines(apply.Output, 8));
                }
                else
                {
                    log("git apply --check non è passato: " + LastLines(check.Output, 8));
                }
            }

            if (plan.PatchTool != null)
            {
                log("patch -p1 --dry-run ...");
                ProcessResult check = ProcessRunner.Run(plan.PatchTool,
                    "-p1 --dry-run -i " + Quote(plan.PatchPath), plan.SourceDir, null, null);
                if (check.ExitCode == 0)
                {
                    ProcessResult apply = ProcessRunner.Run(plan.PatchTool,
                        "-p1 -i " + Quote(plan.PatchPath), plan.SourceDir, null,
                        delegate(string line) { log(line); });
                    if (apply.ExitCode == 0 && PatchMarkers(plan.SourceDir) == 2)
                    {
                        log("Patch Umbrella applicata con patch.exe.");
                        return true;
                    }
                    log("patch.exe non ha completato la patch: " + LastLines(apply.Output, 8));
                }
                else
                {
                    log("patch -p1 --dry-run non è passato: " + LastLines(check.Output, 8));
                }
            }

            error = "La patch non si applica al sorgente. Verifica che sia la revisione 158.0.8127.88 e applica a mano chromium/umbrella-settings.patch.";
            log("ERRORE: " + error);
            return false;
        }

        public static string LastLines(string text, int count)
        {
            if (string.IsNullOrEmpty(text)) return "(nessun output)";
            string[] lines = text.Replace("\r", "").Split('\n');
            int start = Math.Max(0, lines.Length - count);
            StringBuilder result = new StringBuilder();
            for (int i = start; i < lines.Length; i++)
            {
                if (lines[i].Trim().Length == 0) continue;
                if (result.Length > 0) result.Append(" | ");
                result.Append(lines[i].Trim());
            }
            return result.Length == 0 ? "(nessun output)" : result.ToString();
        }
    }

    internal sealed class MainForm : Form
    {
        private readonly TextBox sourceBox;
        private readonly TextBox depotBox;
        private readonly TextBox patchBox;
        private readonly TextBox outBox;
        private readonly TextBox argsBox;
        private readonly CheckBox applyPatchCheck;
        private readonly CheckBox generateGnCheck;
        private readonly Button checkButton;
        private readonly Button startButton;
        private readonly Button cancelButton;
        private readonly Button openButton;
        private readonly Label statusLabel;
        private readonly Label elapsedLabel;
        private readonly Label noteLabel;
        private readonly ProgressBar progress;
        private readonly TextBox logBox;
        private readonly System.Windows.Forms.Timer elapsedTimer;

        private bool running;
        private bool cancelRequested;
        private Thread worker;
        private DateTime startedAt;
        private string logPath;
        private StreamWriter logWriter;

        public MainForm()
        {
            Text = "Umbrella Builder — build di Chromium";
            Width = 1020;
            Height = 740;
            MinimumSize = new Size(840, 620);
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 9F);
            AutoScaleMode = AutoScaleMode.Dpi;

            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 1;
            root.RowCount = 5;
            root.Padding = new Padding(12);
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            TableLayoutPanel fields = new TableLayoutPanel();
            fields.Dock = DockStyle.Fill;
            fields.AutoSize = true;
            fields.ColumnCount = 3;
            fields.RowCount = 6;
            fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 155F));
            fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 88F));

            sourceBox = NewTextBox();
            AddField(fields, 0, "Sorgente Chromium (src con chrome/)", sourceBox, "Sfoglia", BrowseSource);
            depotBox = NewTextBox();
            AddField(fields, 1, "depot_tools (opzionale)", depotBox, "Sfoglia", BrowseDepot);
            patchBox = NewTextBox();
            AddField(fields, 2, "Patch Umbrella", patchBox, "File…", BrowsePatch);
            outBox = NewTextBox();
            AddField(fields, 3, "Cartella build (out)", outBox, "Sfoglia", BrowseOut);

            Label argsLabel = new Label();
            argsLabel.Text = "Argomenti GN";
            argsLabel.TextAlign = ContentAlignment.MiddleLeft;
            argsLabel.Dock = DockStyle.Fill;
            argsBox = NewTextBox();
            argsBox.Multiline = true;
            argsBox.Height = 86;
            argsBox.ScrollBars = ScrollBars.Vertical;
            argsBox.AcceptsReturn = true;
            argsBox.Font = new Font("Consolas", 9F);
            fields.Controls.Add(argsLabel, 0, 4);
            fields.Controls.Add(argsBox, 1, 4);
            fields.SetColumnSpan(argsBox, 2);

            FlowLayoutPanel checks = new FlowLayoutPanel();
            checks.AutoSize = true;
            checks.Dock = DockStyle.Fill;
            checks.Padding = new Padding(0, 4, 0, 0);
            applyPatchCheck = new CheckBox();
            applyPatchCheck.Text = "Applica la patch Umbrella se manca";
            applyPatchCheck.AutoSize = true;
            applyPatchCheck.Checked = true;
            generateGnCheck = new CheckBox();
            generateGnCheck.Text = "Genera args.gn se manca";
            generateGnCheck.AutoSize = true;
            generateGnCheck.Checked = true;
            checks.Controls.Add(applyPatchCheck);
            checks.Controls.Add(generateGnCheck);
            fields.Controls.Add(checks, 1, 5);
            fields.SetColumnSpan(checks, 2);

            FlowLayoutPanel buttons = new FlowLayoutPanel();
            buttons.AutoSize = true;
            buttons.Dock = DockStyle.Fill;
            buttons.Padding = new Padding(0, 8, 0, 8);
            checkButton = NewButton("Verifica", CheckClicked);
            startButton = NewButton("Avvia build", StartClicked);
            startButton.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
            cancelButton = NewButton("Annulla", CancelClicked);
            cancelButton.Enabled = false;
            openButton = NewButton("Apri output", OpenClicked);
            openButton.Enabled = false;
            buttons.Controls.Add(checkButton);
            buttons.Controls.Add(startButton);
            buttons.Controls.Add(cancelButton);
            buttons.Controls.Add(openButton);

            TableLayoutPanel status = new TableLayoutPanel();
            status.Dock = DockStyle.Fill;
            status.AutoSize = true;
            status.ColumnCount = 2;
            status.RowCount = 2;
            status.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            status.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            statusLabel = new Label();
            statusLabel.Text = "Pronto.";
            statusLabel.AutoSize = true;
            statusLabel.Dock = DockStyle.Fill;
            elapsedLabel = new Label();
            elapsedLabel.Text = "";
            elapsedLabel.AutoSize = true;
            elapsedLabel.Anchor = AnchorStyles.Right;
            progress = new ProgressBar();
            progress.Dock = DockStyle.Fill;
            progress.Height = 18;
            progress.Minimum = 0;
            progress.Maximum = 1000;
            status.Controls.Add(statusLabel, 0, 0);
            status.Controls.Add(elapsedLabel, 1, 0);
            status.Controls.Add(progress, 0, 1);
            status.SetColumnSpan(progress, 2);

            logBox = new TextBox();
            logBox.Multiline = true;
            logBox.ReadOnly = true;
            logBox.ScrollBars = ScrollBars.Vertical;
            logBox.Dock = DockStyle.Fill;
            logBox.WordWrap = false;
            logBox.Font = new Font("Consolas", 9F);
            logBox.BackColor = Color.FromArgb(18, 20, 28);
            logBox.ForeColor = Color.FromArgb(230, 235, 245);

            noteLabel = new Label();
            noteLabel.AutoSize = true;
            noteLabel.Dock = DockStyle.Fill;
            noteLabel.Padding = new Padding(0, 6, 0, 0);
            noteLabel.Text = "La build può durare ore. Non chiudere l'app: il log viene salvato in %LOCALAPPDATA%\\UmbrellaBuilder. Il builder non scarica il sorgente: deve essere già sincronizzato.";

            root.Controls.Add(fields, 0, 0);
            root.Controls.Add(buttons, 0, 1);
            root.Controls.Add(status, 0, 2);
            root.Controls.Add(logBox, 0, 3);
            root.Controls.Add(noteLabel, 0, 4);
            Controls.Add(root);

            elapsedTimer = new System.Windows.Forms.Timer();
            elapsedTimer.Interval = 1000;
            elapsedTimer.Tick += delegate { UpdateElapsed(); };

            LoadSettings();
            UpdateSummary();
            FormClosing += OnClosing;
        }

        private static TextBox NewTextBox()
        {
            TextBox box = new TextBox();
            box.Dock = DockStyle.Fill;
            box.Margin = new Padding(3, 4, 3, 4);
            return box;
        }

        private static Button NewButton(string text, EventHandler handler)
        {
            Button button = new Button();
            button.Text = text;
            button.AutoSize = false;
            button.Width = 112;
            button.Height = 30;
            button.Margin = new Padding(3, 0, 3, 0);
            button.Click += handler;
            return button;
        }

        private static void AddField(TableLayoutPanel panel, int row, string labelText, TextBox box, string buttonText, EventHandler handler)
        {
            Label label = new Label();
            label.Text = labelText;
            label.TextAlign = ContentAlignment.MiddleLeft;
            label.Dock = DockStyle.Fill;
            Button button = new Button();
            button.Text = buttonText;
            button.Dock = DockStyle.Fill;
            button.Height = 26;
            button.Margin = new Padding(3, 4, 3, 4);
            button.Click += handler;
            panel.Controls.Add(label, 0, row);
            panel.Controls.Add(box, 1, row);
            panel.Controls.Add(button, 2, row);
        }

        private static string SettingsPath
        {
            get
            {
                string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "UmbrellaBuilder");
                return Path.Combine(directory, "settings.json");
            }
        }

        private void LoadSettings()
        {
            BuilderSettings settings = null;
            try
            {
                if (File.Exists(SettingsPath))
                {
                    JavaScriptSerializer serializer = new JavaScriptSerializer();
                    settings = serializer.Deserialize<BuilderSettings>(File.ReadAllText(SettingsPath));
                }
            }
            catch
            {
                settings = null;
            }
            if (settings == null) settings = new BuilderSettings();

            sourceBox.Text = settings.SourceDir ?? "";
            depotBox.Text = settings.DepotTools ?? "";
            patchBox.Text = string.IsNullOrEmpty(settings.PatchPath) ? BuilderLogic.DefaultPatchPath() : settings.PatchPath;
            outBox.Text = string.IsNullOrEmpty(settings.OutDir) ? @"out\Default" : settings.OutDir;
            argsBox.Text = string.IsNullOrEmpty(settings.BuildArgs) ? BuilderLogic.DefaultArgsText : settings.BuildArgs;
            applyPatchCheck.Checked = settings.ApplyPatch;
            generateGnCheck.Checked = settings.GenerateGn;

            if (sourceBox.Text.Length == 0)
            {
                string fromEnvironment = Environment.GetEnvironmentVariable("UMBRELLA_CHROMIUM_SRC") ?? "";
                if (fromEnvironment.Length > 0) sourceBox.Text = fromEnvironment;
            }
        }

        private BuilderSettings CollectSettings()
        {
            BuilderSettings settings = new BuilderSettings();
            settings.SourceDir = sourceBox.Text.Trim();
            settings.DepotTools = depotBox.Text.Trim();
            settings.PatchPath = patchBox.Text.Trim();
            settings.OutDir = outBox.Text.Trim();
            settings.BuildArgs = argsBox.Text;
            settings.ApplyPatch = applyPatchCheck.Checked;
            settings.GenerateGn = generateGnCheck.Checked;
            return settings;
        }

        private void SaveSettings()
        {
            try
            {
                string path = SettingsPath;
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                File.WriteAllText(path, serializer.Serialize(CollectSettings()), new UTF8Encoding(false));
            }
            catch
            {
                // Settings are a convenience; never block closing.
            }
        }

        private void BrowseSource(object sender, EventArgs e)
        {
            using (FolderBrowserDialog dialog = new FolderBrowserDialog())
            {
                dialog.Description = "Seleziona la cartella src di Chromium (quella con chrome/, build/ e BUILD.gn)";
                dialog.ShowNewFolderButton = false;
                if (sourceBox.Text.Length > 0 && Directory.Exists(sourceBox.Text)) dialog.SelectedPath = sourceBox.Text;
                if (dialog.ShowDialog(this) == DialogResult.OK) sourceBox.Text = BuilderLogic.NormalizeSource(dialog.SelectedPath);
            }
        }

        private void BrowseDepot(object sender, EventArgs e)
        {
            using (FolderBrowserDialog dialog = new FolderBrowserDialog())
            {
                dialog.Description = "Seleziona la cartella depot_tools";
                dialog.ShowNewFolderButton = false;
                if (depotBox.Text.Length > 0 && Directory.Exists(depotBox.Text)) dialog.SelectedPath = depotBox.Text;
                if (dialog.ShowDialog(this) == DialogResult.OK) depotBox.Text = dialog.SelectedPath;
            }
        }

        private void BrowsePatch(object sender, EventArgs e)
        {
            using (OpenFileDialog dialog = new OpenFileDialog())
            {
                dialog.Title = "Seleziona la patch Umbrella";
                dialog.Filter = "Patch (*.patch)|*.patch|Tutti i file (*.*)|*.*";
                if (File.Exists(patchBox.Text)) dialog.FileName = patchBox.Text;
                if (dialog.ShowDialog(this) == DialogResult.OK) patchBox.Text = dialog.FileName;
            }
        }

        private void BrowseOut(object sender, EventArgs e)
        {
            using (FolderBrowserDialog dialog = new FolderBrowserDialog())
            {
                dialog.Description = "Seleziona la cartella di build (out\\Default)";
                dialog.ShowNewFolderButton = true;
                string source = BuilderLogic.NormalizeSource(sourceBox.Text);
                if (source.Length > 0 && Directory.Exists(source)) dialog.SelectedPath = source;
                if (dialog.ShowDialog(this) == DialogResult.OK)
                {
                    string selected = dialog.SelectedPath;
                    if (source.Length > 0 && selected.StartsWith(source, StringComparison.OrdinalIgnoreCase))
                    {
                        selected = selected.Substring(source.Length).TrimStart('\\');
                    }
                    outBox.Text = selected.Length == 0 ? @"out\Default" : selected;
                }
            }
        }

        private void CheckClicked(object sender, EventArgs e)
        {
            BuilderSettings settings = CollectSettings();
            SaveSettings();
            logBox.Clear();
            AppendLog("== Verifica ==");
            BuildPlan plan = BuilderLogic.CreatePlan(settings, true);
            ReportPlan(plan);
            if (plan.Ok)
            {
                statusLabel.Text = "Configurazione valida.";
                statusLabel.ForeColor = Color.FromArgb(20, 110, 40);
            }
            else
            {
                statusLabel.Text = "Configurazione incompleta: " + plan.Errors.Count + " errore/i.";
                statusLabel.ForeColor = Color.FromArgb(150, 30, 30);
                MessageBox.Show(this, string.Join(Environment.NewLine, plan.Errors.ToArray()),
                    "Verifica non riuscita", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            openButton.Enabled = File.Exists(Path.Combine(plan.OutDir, "chrome.exe"));
        }

        private void ReportPlan(BuildPlan plan)
        {
            AppendLog("Sorgente: " + (plan.SourceDir.Length == 0 ? "(non indicato)" : plan.SourceDir));
            AppendLog("Output:   " + plan.OutDir);
            AppendLog("Patch:    " + plan.PatchPath + (plan.PatchApplied ? " (già applicata)" : " (da applicare)"));
            AppendLog("autoninja: " + (plan.Autoninja ?? "non trovato"));
            AppendLog("ninja:     " + (plan.Ninja ?? "non trovato"));
            AppendLog("gn:        " + (plan.Gn ?? "non trovato"));
            AppendLog("git:       " + (plan.Git ?? "non trovato"));
            AppendLog("patch:     " + (plan.PatchTool ?? "non trovato"));
            AppendLog("args.gn:   " + (plan.ArgsExists ? "presente" : "assente") + "; build.ninja: " + (plan.BuildNinjaExists ? "presente" : "assente"));
            foreach (string warning in plan.Warnings) AppendLog("ATTENZIONE: " + warning);
            foreach (string error in plan.Errors) AppendLog("ERRORE: " + error);
            if (plan.Ok && plan.Warnings.Count == 0) AppendLog("Nessun problema rilevato.");
        }

        private void UpdateSummary()
        {
            BuilderSettings settings = CollectSettings();
            BuildPlan plan = BuilderLogic.CreatePlan(settings, false);
            statusLabel.Text = plan.Ok ? "Pronto." : "Manca: " + plan.Errors[0];
            statusLabel.ForeColor = plan.Ok ? SystemColors.ControlText : Color.FromArgb(150, 30, 30);
        }

        private void StartClicked(object sender, EventArgs e)
        {
            if (running) return;
            BuilderSettings settings = CollectSettings();
            SaveSettings();
            BuildPlan plan = BuilderLogic.CreatePlan(settings, true);
            logBox.Clear();
            if (!plan.Ok)
            {
                ReportPlan(plan);
                statusLabel.Text = "Correggi gli errori prima di avviare la build.";
                statusLabel.ForeColor = Color.FromArgb(150, 30, 30);
                MessageBox.Show(this, string.Join(Environment.NewLine, plan.Errors.ToArray()),
                    "Build non avviata", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            sourceBox.Text = plan.SourceDir;
            outBox.Text = plan.OutDir;
            running = true;
            cancelRequested = false;
            startedAt = DateTime.Now;
            progress.Value = 0;
            statusLabel.ForeColor = SystemColors.ControlText;
            statusLabel.Text = "Avvio…";
            elapsedLabel.Text = "00:00";
            SetRunningControls(true);
            logPath = Path.Combine(Path.GetDirectoryName(SettingsPath),
                "build-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".log");
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(logPath));
                logWriter = new StreamWriter(logPath, false, new UTF8Encoding(false));
                logWriter.AutoFlush = true;
            }
            catch
            {
                logWriter = null;
            }
            AppendLog("Log: " + (logWriter != null ? logPath : "(non scrivibile)"));
            elapsedTimer.Start();
            worker = new Thread(delegate() { RunBuild(plan); });
            worker.IsBackground = true;
            worker.Start();
        }

        private void SetRunningControls(bool isRunning)
        {
            checkButton.Enabled = !isRunning;
            startButton.Enabled = !isRunning;
            cancelButton.Enabled = isRunning;
            sourceBox.Enabled = !isRunning;
            depotBox.Enabled = !isRunning;
            patchBox.Enabled = !isRunning;
            outBox.Enabled = !isRunning;
            argsBox.Enabled = !isRunning;
            applyPatchCheck.Enabled = !isRunning;
            generateGnCheck.Enabled = !isRunning;
        }

        private void RunBuild(BuildPlan plan)
        {
            bool ok = false;
            string message = "";
            try
            {
                AppendLog("Sorgente: " + plan.SourceDir);
                AppendLog("Output:   " + plan.OutDir);
                AppendLog("Patch:    " + plan.PatchPath);
                if (cancelRequested) throw new OperationCanceledException();

                string patchError;
                if (!BuilderLogic.EnsurePatch(plan, new Action<string>(AppendLog), out patchError))
                {
                    message = patchError;
                }
                else if (cancelRequested)
                {
                    message = "Build annullata.";
                }
                else if (!PrepareGn(plan))
                {
                    message = "Configurazione GN non completata.";
                }
                else if (cancelRequested)
                {
                    message = "Build annullata.";
                }
                else if (Compile(plan))
                {
                    ok = true;
                }
                else
                {
                    message = cancelRequested ? "Build annullata." : "La compilazione non è riuscita. Controlla il log.";
                }
            }
            catch (OperationCanceledException)
            {
                message = "Build annullata.";
            }
            catch (Exception error)
            {
                message = error.Message;
                AppendLog("ERRORE: " + error);
            }
            BeginInvoke(new Action<bool, string>(FinishBuild), ok, message);
        }

        private bool PrepareGn(BuildPlan plan)
        {
            string argsGn = Path.Combine(plan.OutDir, "args.gn");
            string buildNinja = Path.Combine(plan.OutDir, "build.ninja");
            try
            {
                if (!File.Exists(argsGn) && !File.Exists(buildNinja))
                {
                    if (!plan.GenerateGn)
                    {
                        AppendLog("args.gn assente e generazione GN disattivata.");
                        return false;
                    }
                    Directory.CreateDirectory(plan.OutDir);
                    File.WriteAllText(argsGn, plan.ArgsText, new UTF8Encoding(false));
                    AppendLog("Creato " + argsGn);
                }
                if (File.Exists(buildNinja))
                {
                    AppendLog("build.ninja già presente: salto gn gen.");
                    return true;
                }
                if (plan.Gn == null)
                {
                    AppendLog("ERRORE: gn non trovato.");
                    return false;
                }
                AppendLog("gn gen " + plan.OutDir);
                return RunTool(plan, plan.Gn, "gen " + BuilderLogic.Quote(plan.OutDir)) == 0;
            }
            catch (Exception error)
            {
                AppendLog("ERRORE GN: " + error.Message);
                return false;
            }
        }

        private bool Compile(BuildPlan plan)
        {
            string tool = plan.CompileTool;
            if (tool == null)
            {
                AppendLog("ERRORE: nessun compilatore (autoninja/ninja) disponibile.");
                return false;
            }
            AppendLog("Compilazione con " + tool);
            int code = RunTool(plan, tool, "-C " + BuilderLogic.Quote(plan.OutDir) + " chrome");
            if (cancelRequested)
            {
                AppendLog("Compilazione annullata.");
                return false;
            }
            if (code != 0)
            {
                AppendLog("autoninja/ninja è uscito con codice " + code + ".");
                return false;
            }
            string chrome = Path.Combine(plan.OutDir, "chrome.exe");
            if (!File.Exists(chrome))
            {
                AppendLog("La build è terminata ma chrome.exe non esiste in " + plan.OutDir);
                return false;
            }
            AppendLog("Build completata: " + chrome);
            return true;
        }

        private int RunTool(BuildPlan plan, string tool, string arguments)
        {
            Dictionary<string, string> environment = new Dictionary<string, string>();
            environment["DEPOT_TOOLS_WIN_TOOLCHAIN"] = "0";
            string path = Environment.GetEnvironmentVariable("PATH") ?? "";
            StringBuilder prefix = new StringBuilder();
            if (!string.IsNullOrEmpty(plan.DepotTools)) prefix.Append(plan.DepotTools).Append(';');
            prefix.Append(Path.Combine(plan.SourceDir, "third_party", "ninja")).Append(';');
            environment["PATH"] = prefix.ToString() + path;

            bool batch = tool.EndsWith(".bat", StringComparison.OrdinalIgnoreCase) ||
                         tool.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase);
            ProcessResult result;
            if (batch)
            {
                result = ProcessRunner.Run("cmd.exe", "/c \"\"" + tool + "\" " + arguments + "\"",
                    plan.SourceDir, environment, new Action<string>(HandleBuildLine));
            }
            else
            {
                result = ProcessRunner.Run(tool, arguments, plan.SourceDir, environment,
                    new Action<string>(HandleBuildLine));
            }
            if (!string.IsNullOrEmpty(result.Error)) AppendLog("ERRORE processo: " + result.Error);
            return result.ExitCode;
        }

        private void HandleBuildLine(string line)
        {
            AppendLog(line);
            Match match = Regex.Match(line, @"^\[(\d+)/(\d+)\]");
            if (match.Success)
            {
                int done;
                int total;
                if (int.TryParse(match.Groups[1].Value, out done) && int.TryParse(match.Groups[2].Value, out total) && total > 0)
                {
                    int value = (int)Math.Min(1000L, done * 1000L / total);
                    string text = string.Format("Compilazione {0}/{1} ({2}%)", done, total, done * 100 / total);
                    BeginInvoke(new Action<int, string>(SetProgress), value, text);
                }
            }
        }

        private void SetProgress(int value, string text)
        {
            progress.Value = Math.Max(0, Math.Min(1000, value));
            statusLabel.Text = text;
        }

        private void CancelClicked(object sender, EventArgs e)
        {
            if (!running) return;
            cancelRequested = true;
            AppendLog("Annullamento richiesto…");
            statusLabel.Text = "Annullamento…";
            cancelButton.Enabled = false;
            ProcessRunner.KillCurrent();
        }

        private void FinishBuild(bool ok, string message)
        {
            running = false;
            elapsedTimer.Stop();
            SetRunningControls(false);
            if (ok)
            {
                progress.Value = 1000;
                statusLabel.Text = "Build completata.";
                statusLabel.ForeColor = Color.FromArgb(20, 110, 40);
                openButton.Enabled = true;
            }
            else
            {
                statusLabel.Text = string.IsNullOrEmpty(message) ? "Build non completata." : message;
                statusLabel.ForeColor = Color.FromArgb(150, 30, 30);
            }
            if (!string.IsNullOrEmpty(message)) AppendLog(message);
            if (logWriter != null)
            {
                try { logWriter.Dispose(); } catch { }
                logWriter = null;
            }
        }

        private void OpenClicked(object sender, EventArgs e)
        {
            string source = BuilderLogic.NormalizeSource(sourceBox.Text);
            string outDir = outBox.Text.Trim();
            string full = Path.IsPathRooted(outDir) ? outDir : Path.Combine(source, outDir);
            try
            {
                if (Directory.Exists(full)) Process.Start("explorer.exe", BuilderLogic.Quote(full));
            }
            catch (Exception error)
            {
                MessageBox.Show(this, error.Message, "Umbrella Builder", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void UpdateElapsed()
        {
            if (!running) return;
            TimeSpan elapsed = DateTime.Now - startedAt;
            elapsedLabel.Text = string.Format("{0:00}:{1:00}:{2:00}", (int)elapsed.TotalHours, elapsed.Minutes, elapsed.Seconds);
        }

        private void AppendLog(string text)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action<string>(AppendLog), text);
                return;
            }
            if (text == null) return;
            if (logBox.TextLength > 350000)
            {
                logBox.Text = logBox.Text.Substring(logBox.TextLength - 250000);
            }
            logBox.AppendText(text + Environment.NewLine);
            logBox.SelectionStart = logBox.TextLength;
            logBox.ScrollToCaret();
            if (logWriter != null)
            {
                try { logWriter.WriteLine(text); } catch { }
            }
        }

        private void OnClosing(object sender, FormClosingEventArgs e)
        {
            SaveSettings();
            if (!running) return;
            DialogResult answer = MessageBox.Show(this,
                "La build è in corso. Annullarla e chiudere?", "Umbrella Builder",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (answer != DialogResult.Yes)
            {
                e.Cancel = true;
                return;
            }
            cancelRequested = true;
            ProcessRunner.KillCurrent();
        }
    }

    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            if (args.Length > 0 && (args[0] == "--check" || args[0] == "--dry-run" || args[0] == "--apply-patch"))
            {
                return RunCommandLine(args);
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
            return 0;
        }

        private static int RunCommandLine(string[] args)
        {
            string mode = args[0];
            string source = args.Length > 1 ? args[1] : "";
            string reportPath = args.Length > 2 ? args[2] : Path.Combine(Path.GetTempPath(), "umbrella-builder-report.txt");
            BuilderSettings settings = new BuilderSettings();
            settings.SourceDir = source;
            settings.PatchPath = BuilderLogic.DefaultPatchPath();
            settings.OutDir = @"out\Default";
            settings.ApplyPatch = true;
            settings.GenerateGn = true;
            BuildPlan plan = BuilderLogic.CreatePlan(settings, true);

            StringBuilder report = new StringBuilder();
            report.AppendLine("Umbrella Builder — " + mode);
            report.AppendLine("Data: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
            report.AppendLine("Sorgente: " + (plan.SourceDir.Length == 0 ? "(non indicato)" : plan.SourceDir));
            report.AppendLine("Output: " + plan.OutDir);
            report.AppendLine("Patch: " + plan.PatchPath);
            report.AppendLine("Patch applicata: " + (plan.PatchApplied ? "sì" : "no") + " (marker " + plan.PatchMarkers + "/2)");
            report.AppendLine("args.gn: " + (plan.ArgsExists ? "sì" : "no") + "; build.ninja: " + (plan.BuildNinjaExists ? "sì" : "no"));
            report.AppendLine("autoninja: " + (plan.Autoninja ?? "non trovato"));
            report.AppendLine("ninja: " + (plan.Ninja ?? "non trovato"));
            report.AppendLine("gn: " + (plan.Gn ?? "non trovato"));
            report.AppendLine("git: " + (plan.Git ?? "non trovato"));
            report.AppendLine("patch: " + (plan.PatchTool ?? "non trovato"));
            report.AppendLine("python: " + (plan.Python ?? "non trovato"));
            report.AppendLine();
            foreach (string warning in plan.Warnings) report.AppendLine("ATTENZIONE: " + warning);
            foreach (string error in plan.Errors) report.AppendLine("ERRORE: " + error);

            if (mode == "--dry-run")
            {
                report.AppendLine();
                report.AppendLine("Comandi previsti:");
                report.AppendLine("  patch: " + (plan.PatchApplied ? "già applicata" : "git apply / patch -p1"));
                if (!plan.ArgsExists) report.AppendLine("  gn gen " + plan.OutDir);
                if (plan.CompileTool != null)
                {
                    report.AppendLine("  " + plan.CompileTool + " -C " + plan.OutDir + " chrome");
                }
            }

            bool ok = plan.Ok;
            if (mode == "--apply-patch")
            {
                string error;
                bool applied = BuilderLogic.EnsurePatch(plan, delegate(string line) { report.AppendLine(line); }, out error);
                if (!applied)
                {
                    report.AppendLine("ERRORE: " + error);
                    ok = false;
                }
                bool marked = BuilderLogic.PatchMarkers(plan.SourceDir) == 2;
                report.AppendLine("Patch applicata dopo il tentativo: " + (marked ? "sì" : "no"));
                // Applying the patch does not require autoninja/gn to be present.
                ok = applied && marked;
            }

            try
            {
                File.WriteAllText(reportPath, report.ToString(), new UTF8Encoding(false));
            }
            catch
            {
                return 2;
            }
            return ok ? 0 : 1;
        }
    }
}
