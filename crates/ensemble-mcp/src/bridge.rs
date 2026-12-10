use crate::server::McpServer;
use crate::tools::get_mcp_all_tool_definitions;
use crate::transport::ipc::{connect_ipc, default_ipc_path, IpcStream};
use serde_json::{json, Value};
use std::path::Path;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::time::{timeout, Duration};

pub struct McpBridge;

impl McpBridge {
    pub fn resolve_ipc_path() -> String {
        let info = McpServer::read_discovery_file();
        if let Some(ipc_path) = info.get("ipcPath").and_then(|v| v.as_str()) {
            let trimmed = ipc_path.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        default_ipc_path()
    }

    pub fn resolve_server_url() -> String {
        let info = McpServer::read_discovery_file();
        if info
            .get("httpEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
        {
            if let Some(url) = info.get("url").and_then(|v| v.as_str()) {
                let trimmed = url.trim();
                if !trimmed.is_empty() {
                    return trimmed.to_string();
                }
            }
        }
        String::new()
    }

    pub fn run_status_check() -> i32 {
        let disc_path = McpServer::discovery_file_path();
        let disc_exists = Path::new(&disc_path).exists();
        let info = McpServer::read_discovery_file();
        let ipc_path = Self::resolve_ipc_path();
        let http_enabled = info
            .get("httpEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let http_url = Self::resolve_server_url();

        println!("=== Ensemble MCP Diagnostic Status ===");
        println!("Discovery File : {}", disc_path);
        println!(
            "File Exists    : {}",
            if disc_exists { "YES" } else { "NO" }
        );
        if disc_exists {
            println!(
                "Recorded PID   : {}",
                info.get("pid").and_then(|v| v.as_u64()).unwrap_or(0)
            );
            println!(
                "Started At     : {}",
                info.get("startedAt").and_then(|v| v.as_str()).unwrap_or("")
            );
        }
        println!("Target IPC     : {}", ipc_path);
        println!(
            "Streamable HTTP: {}",
            if http_enabled { "ENABLED" } else { "DISABLED" }
        );
        if http_enabled && !http_url.is_empty() {
            println!("HTTP Endpoint  : {}", http_url);
        }

        let rt = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(r) => r,
            Err(e) => {
                println!("Runtime Error  : {}", e);
                return 1;
            }
        };

        let probe_result = rt.block_on(Self::probe_ipc_handshake(&ipc_path));
        match probe_result {
            Ok(server_name) => {
                println!("IPC Connection : OK ({})", server_name);
                0
            }
            Err(err) => {
                println!("IPC Connection : FAILED ({})", err);
                1
            }
        }
    }

    async fn probe_ipc_handshake(ipc_path: &str) -> Result<String, String> {
        let stream = timeout(Duration::from_secs(2), connect_ipc(ipc_path))
            .await
            .map_err(|_| "IPC connection timed out".to_string())?
            .map_err(|e| format!("IPC unavailable: {}", e))?;

        let (read_half, mut write_half) = tokio::io::split(stream);
        let mut lines = BufReader::new(read_half).lines();

        let init_req = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {
                    "name": "ensemble-mcp-status",
                    "version": "1.3.0"
                }
            }
        });
        let init_line = format!("{}\n", init_req);
        write_half
            .write_all(init_line.as_bytes())
            .await
            .map_err(|e| format!("Failed writing initialize: {}", e))?;
        write_half
            .flush()
            .await
            .map_err(|e| format!("Failed flushing initialize: {}", e))?;

        let init_resp = timeout(Duration::from_secs(3), lines.next_line())
            .await
            .map_err(|_| "Timed out waiting for initialize response".to_string())?
            .map_err(|e| format!("Failed reading initialize response: {}", e))?
            .ok_or_else(|| "IPC closed before initialize response".to_string())?;

        let parsed: Value = serde_json::from_str(&init_resp)
            .map_err(|e| format!("Invalid initialize JSON: {}", e))?;
        let server_name = parsed
            .pointer("/result/serverInfo/name")
            .and_then(|v| v.as_str())
            .unwrap_or("ensemble-ao3-typewriter")
            .to_string();

        let notif = json!({
            "jsonrpc": "2.0",
            "method": "notifications/initialized"
        });
        write_half
            .write_all(format!("{}\n", notif).as_bytes())
            .await
            .map_err(|e| format!("Failed writing initialized notification: {}", e))?;
        write_half
            .flush()
            .await
            .map_err(|e| format!("Failed flushing initialized notification: {}", e))?;

        let ping_req = json!({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "ping"
        });
        write_half
            .write_all(format!("{}\n", ping_req).as_bytes())
            .await
            .map_err(|e| format!("Failed writing ping: {}", e))?;
        write_half
            .flush()
            .await
            .map_err(|e| format!("Failed flushing ping: {}", e))?;

        let ping_resp = timeout(Duration::from_secs(3), lines.next_line())
            .await
            .map_err(|_| "Timed out waiting for ping response".to_string())?
            .map_err(|e| format!("Failed reading ping response: {}", e))?
            .ok_or_else(|| "IPC closed before ping response".to_string())?;

        let ping_json: Value =
            serde_json::from_str(&ping_resp).map_err(|e| format!("Invalid ping JSON: {}", e))?;
        if ping_json.get("error").is_some() {
            return Err(format!("Ping returned error: {}", ping_json));
        }

        Ok(server_name)
    }

    pub fn run_bridge() -> i32 {
        let rt = match tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
        {
            Ok(r) => r,
            Err(e) => {
                eprintln!("[MCP Bridge] Failed to build Tokio runtime: {}", e);
                return 1;
            }
        };

        rt.block_on(Self::run_bridge_async())
    }

    async fn run_bridge_async() -> i32 {
        let stdin = tokio::io::stdin();
        let mut stdin_lines = BufReader::new(stdin).lines();
        let mut stdout = tokio::io::stdout();

        let initial_ipc = Self::resolve_ipc_path();
        if let Ok(stream) = connect_ipc(&initial_ipc).await {
            return Self::pump_persistent_ipc(&mut stdin_lines, &mut stdout, stream, None).await;
        }

        // Offline loop: keep answering basic discovery requests locally, and switch to
        // a persistent IPC session the moment Ensemble becomes reachable.
        loop {
            let line = match stdin_lines.next_line().await {
                Ok(Some(l)) => l,
                Ok(None) => return 0,
                Err(e) => {
                    eprintln!("[MCP Bridge] stdin read error: {}", e);
                    return 1;
                }
            };

            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }

            let ipc_path = Self::resolve_ipc_path();
            if let Ok(stream) = connect_ipc(&ipc_path).await {
                return Self::pump_persistent_ipc(
                    &mut stdin_lines,
                    &mut stdout,
                    stream,
                    Some(trimmed.to_string()),
                )
                .await;
            }

            if let Some(resp) = Self::handle_offline_message(trimmed) {
                let out = format!("{}\n", resp);
                if stdout.write_all(out.as_bytes()).await.is_err() || stdout.flush().await.is_err()
                {
                    return 1;
                }
            }
        }
    }

    async fn pump_persistent_ipc(
        stdin_lines: &mut tokio::io::Lines<BufReader<tokio::io::Stdin>>,
        stdout: &mut tokio::io::Stdout,
        stream: IpcStream,
        first_line: Option<String>,
    ) -> i32 {
        let (ipc_read, mut ipc_write) = tokio::io::split(stream);
        let mut ipc_lines = BufReader::new(ipc_read).lines();

        if let Some(line) = first_line {
            let payload = format!("{}\n", line);
            if ipc_write.write_all(payload.as_bytes()).await.is_err()
                || ipc_write.flush().await.is_err()
            {
                return 1;
            }
        }

        loop {
            tokio::select! {
                stdin_res = stdin_lines.next_line() => {
                    match stdin_res {
                        Ok(Some(line)) => {
                            let trimmed = line.trim();
                            if trimmed.is_empty() {
                                continue;
                            }
                            let payload = format!("{}\n", trimmed);
                            if ipc_write.write_all(payload.as_bytes()).await.is_err()
                                || ipc_write.flush().await.is_err()
                            {
                                return 1;
                            }
                        }
                        Ok(None) => return 0,
                        Err(e) => {
                            eprintln!("[MCP Bridge] stdin error: {}", e);
                            return 1;
                        }
                    }
                }
                ipc_res = ipc_lines.next_line() => {
                    match ipc_res {
                        Ok(Some(line)) => {
                            let trimmed = line.trim();
                            if trimmed.is_empty() {
                                continue;
                            }
                            let payload = format!("{}\n", trimmed);
                            if stdout.write_all(payload.as_bytes()).await.is_err()
                                || stdout.flush().await.is_err()
                            {
                                return 1;
                            }
                        }
                        Ok(None) => return 0,
                        Err(e) => {
                            eprintln!("[MCP Bridge] IPC read error: {}", e);
                            return 1;
                        }
                    }
                }
            }
        }
    }

    fn handle_offline_message(raw_json: &str) -> Option<String> {
        let req: Value = serde_json::from_str(raw_json).ok()?;
        let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");
        let id = req.get("id").cloned();

        id.as_ref()?;

        let resp = match method {
            "initialize" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "protocolVersion": "2025-03-26",
                    "capabilities": {
                        "tools": {},
                        "resources": {}
                    },
                    "serverInfo": {
                        "name": "ensemble-ao3-typewriter",
                        "version": "1.3.0"
                    }
                }
            }),
            "notifications/initialized" => return None,
            "ping" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {}
            }),
            "tools/list" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "tools": get_mcp_all_tool_definitions()
                }
            }),
            "resources/list" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "resources": []
                }
            }),
            _ => json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": {
                    "code": -32001,
                    "message": "Ensemble is not running or MCP access is disabled. Launch Ensemble and enable MCP access to use live tools."
                }
            }),
        };

        Some(resp.to_string())
    }
}
