package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const chunkSize = 5 * 1024 * 1024 // 5MB

// Config carregada do ~/.dropmidia/config.json ou flags
type Config struct {
	APIBase  string `json:"api_base"`
	Token    string `json:"token"`
	FolderID string `json:"folder_id"`
}

func loadConfig() Config {
	cfg := Config{APIBase: "http://localhost:3001/api/v1"}
	home, _ := os.UserHomeDir()
	data, err := os.ReadFile(filepath.Join(home, ".dropmidia", "config.json"))
	if err == nil {
		json.Unmarshal(data, &cfg)
	}
	return cfg
}

func saveConfig(cfg Config) {
	home, _ := os.UserHomeDir()
	dir := filepath.Join(home, ".dropmidia")
	os.MkdirAll(dir, 0700)
	data, _ := json.MarshalIndent(cfg, "", "  ")
	os.WriteFile(filepath.Join(dir, "config.json"), data, 0600)
}

// hashFile calcula SHA-256 de um arquivo sem carregá-lo inteiro na memória
func hashFile(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// apiRequest faz uma requisição HTTP com token
func apiRequest(cfg Config, method, endpoint string, body io.Reader, contentType string) (*http.Response, error) {
	url := cfg.APIBase + endpoint
	req, err := http.NewRequest(method, url, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	return http.DefaultClient.Do(req)
}

// login autentica e salva o token
func cmdLogin(email, password string) {
	cfg := loadConfig()
	payload := fmt.Sprintf(`{"email":"%s","password":"%s"}`, email, password)
	resp, err := http.Post(cfg.APIBase+"/auth/login", "application/json", strings.NewReader(payload))
	if err != nil {
		fmt.Fprintln(os.Stderr, "Erro de conexão:", err)
		os.Exit(1)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		fmt.Fprintln(os.Stderr, "Login falhou — verifique e-mail e senha.")
		os.Exit(1)
	}
	var result map[string]string
	json.NewDecoder(resp.Body).Decode(&result)
	cfg.Token = result["accessToken"]
	saveConfig(cfg)
	fmt.Println("✅ Login realizado com sucesso!")
}

// syncPush sincroniza um diretório local → servidor
func cmdSyncPush(localDir, folderID string) {
	cfg := loadConfig()
	if folderID != "" {
		cfg.FolderID = folderID
	}
	if cfg.Token == "" {
		fmt.Fprintln(os.Stderr, "⚠️  Você precisa fazer login primeiro: dropmidia login")
		os.Exit(1)
	}
	if cfg.FolderID == "" {
		fmt.Fprintln(os.Stderr, "⚠️  Informe o folder-id: dropmidia push --folder <uuid>")
		os.Exit(1)
	}

	entries, err := os.ReadDir(localDir)
	if err != nil {
		fmt.Fprintln(os.Stderr, "Erro ao ler diretório:", err)
		os.Exit(1)
	}

	for _, entry := range entries {
		if entry.IsDir() {
			continue // MVP: apenas arquivos no nível raiz
		}
		filePath := filepath.Join(localDir, entry.Name())
		info, _ := entry.Info()
		fmt.Printf("📤 Enviando: %s (%s)\n", entry.Name(), humanBytes(info.Size()))

		// Hash SHA-256
		hash, err := hashFile(filePath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "  ❌ Erro ao calcular hash: %v\n", err)
			continue
		}

		// Iniciar upload
		initPayload := fmt.Sprintf(`{"name":%q,"folderId":%q,"sizeBytes":%d,"contentHash":%q}`,
			entry.Name(), cfg.FolderID, info.Size(), hash)
		initResp, err := apiRequest(cfg, "POST", "/files/upload/initialize", strings.NewReader(initPayload), "application/json")
		if err != nil {
			fmt.Fprintf(os.Stderr, "  ❌ Erro: %v\n", err)
			continue
		}
		defer initResp.Body.Close()
		var fileRecord map[string]interface{}
		json.NewDecoder(initResp.Body).Decode(&fileRecord)
		fileUUID, _ := fileRecord["id"].(string)

		if status, _ := fileRecord["uploadStatus"].(string); status == "COMPLETE" {
			fmt.Printf("  ✅ Deduplicado — arquivo já estava no servidor!\n")
			continue
		}

		// Verificar progresso anterior
		statusResp, _ := apiRequest(cfg, "GET", "/files/"+fileUUID+"/upload/status", nil, "")
		startChunk := 0
		if statusResp != nil {
			var statusData map[string]interface{}
			json.NewDecoder(statusResp.Body).Decode(&statusData)
			if rc, ok := statusData["receivedChunks"].(float64); ok {
				startChunk = int(rc)
			}
			statusResp.Body.Close()
		}

		// Enviar chunks
		f, _ := os.Open(filePath)
		defer f.Close()
		f.Seek(int64(startChunk)*chunkSize, io.SeekStart)
		totalChunks := int((info.Size() + chunkSize - 1) / chunkSize)

		for i := startChunk; i < totalChunks; i++ {
			chunk := make([]byte, chunkSize)
			n, err := f.Read(chunk)
			if n == 0 || err == io.EOF {
				break
			}
			chunk = chunk[:n]

			var buf bytes.Buffer
			w := multipart.NewWriter(&buf)
			w.WriteField("chunkIndex", fmt.Sprintf("%d", i))
			fw, _ := w.CreateFormFile("chunk", "chunk")
			fw.Write(chunk)
			w.Close()

			apiRequest(cfg, "POST", "/files/upload/"+fileUUID+"/chunk", &buf, w.FormDataContentType())
			pct := int(float64(i+1) / float64(totalChunks) * 100)
			fmt.Printf("  \r  [%-30s] %3d%%", strings.Repeat("█", pct*30/100), pct)
		}

		// Finalizar
		apiRequest(cfg, "POST", "/files/upload/"+fileUUID+"/finalize", nil, "")
		fmt.Printf("\n  ✅ Concluído!\n")
	}
	fmt.Println("\n🎉 Sync push finalizado!")
}

type FolderContents struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Children []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"children"`
	Files []struct {
		ID        string `json:"id"`
		Name      string `json:"name"`
		SizeBytes int64  `json:"sizeBytes"`
	} `json:"files"`
}

func downloadFolder(cfg Config, folderID, localDir string) error {
	resp, err := apiRequest(cfg, "GET", "/folders/"+folderID+"/contents", nil, "")
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return fmt.Errorf("erro ao obter pasta %s: status %d", folderID, resp.StatusCode)
	}

	var folder FolderContents
	if err := json.NewDecoder(resp.Body).Decode(&folder); err != nil {
		return err
	}

	os.MkdirAll(localDir, 0755)

	for _, f := range folder.Files {
		filePath := filepath.Join(localDir, f.Name)
		fmt.Printf("📥 Baixando arquivo: %s (%s)\n", f.Name, humanBytes(f.SizeBytes))
		err := downloadFile(cfg, f.ID, filePath, f.SizeBytes)
		if err != nil {
			fmt.Fprintf(os.Stderr, "  ❌ Erro ao baixar %s: %v\n", f.Name, err)
		} else {
			fmt.Printf("\n  ✅ Concluído!\n")
		}
	}

	for _, child := range folder.Children {
		childDir := filepath.Join(localDir, child.Name)
		fmt.Printf("📁 Entrando na subpasta: %s\n", child.Name)
		if err := downloadFolder(cfg, child.ID, childDir); err != nil {
			fmt.Fprintf(os.Stderr, "  ❌ Erro ao processar subpasta %s: %v\n", child.Name, err)
		}
	}

	return nil
}

func downloadFile(cfg Config, fileID, destPath string, sizeBytes int64) error {
	out, err := os.Create(destPath)
	if err != nil {
		return err
	}
	defer out.Close()

	resp, err := apiRequest(cfg, "GET", "/files/"+fileID+"/download", nil, "")
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return fmt.Errorf("status HTTP %d", resp.StatusCode)
	}

	buf := make([]byte, 32*1024)
	var downloaded int64
	for {
		n, err := resp.Body.Read(buf)
		if n > 0 {
			out.Write(buf[:n])
			downloaded += int64(n)
			var pct int
			if sizeBytes > 0 {
				pct = int(float64(downloaded) / float64(sizeBytes) * 100)
			}
			if pct > 100 {
				pct = 100
			}
			barLen := pct * 30 / 100
			fmt.Printf("  \r  [%-30s] %3d%%", strings.Repeat("█", barLen), pct)
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// cmdSyncPull sincroniza um diretório servidor → local
func cmdSyncPull(localDir, folderID string) {
	cfg := loadConfig()
	if folderID != "" {
		cfg.FolderID = folderID
	}
	if cfg.Token == "" {
		fmt.Fprintln(os.Stderr, "⚠️  Você precisa fazer login primeiro: dropmidia login")
		os.Exit(1)
	}
	if cfg.FolderID == "" {
		fmt.Fprintln(os.Stderr, "⚠️  Informe o folder-id: dropmidia pull --folder <uuid>")
		os.Exit(1)
	}

	os.MkdirAll(localDir, 0755)

	fmt.Printf("🔄 Iniciando pull da pasta %s para %s\n", cfg.FolderID, localDir)
	if err := downloadFolder(cfg, cfg.FolderID, localDir); err != nil {
		fmt.Fprintln(os.Stderr, "❌ Erro fatal no pull:", err)
		os.Exit(1)
	}

	fmt.Println("\n🎉 Sync pull finalizado com sucesso!")
}

func humanBytes(b int64) string {
	if b < 1024 {
		return fmt.Sprintf("%d B", b)
	} else if b < 1024*1024 {
		return fmt.Sprintf("%.1f KB", float64(b)/1024)
	} else if b < 1024*1024*1024 {
		return fmt.Sprintf("%.1f MB", float64(b)/1024/1024)
	}
	return fmt.Sprintf("%.2f GB", float64(b)/1024/1024/1024)
}

func main() {
	if len(os.Args) < 2 {
		printHelp()
		return
	}

	switch os.Args[1] {
	case "login":
		if len(os.Args) < 4 {
			fmt.Println("Uso: dropmidia login <email> <senha>")
			os.Exit(1)
		}
		cmdLogin(os.Args[2], os.Args[3])

	case "push":
		dir := "."
		folder := ""
		for i := 2; i < len(os.Args); i++ {
			if os.Args[i] == "--dir" && i+1 < len(os.Args) {
				dir = os.Args[i+1]
				i++
			} else if os.Args[i] == "--folder" && i+1 < len(os.Args) {
				folder = os.Args[i+1]
				i++
			}
		}
		cmdSyncPush(dir, folder)

	case "pull":
		dir := "."
		folder := ""
		for i := 2; i < len(os.Args); i++ {
			if os.Args[i] == "--dir" && i+1 < len(os.Args) {
				dir = os.Args[i+1]
				i++
			} else if os.Args[i] == "--folder" && i+1 < len(os.Args) {
				folder = os.Args[i+1]
				i++
			}
		}
		cmdSyncPull(dir, folder)

	case "config":
		cfg := loadConfig()
		cfg.APIBase = "http://localhost:3001/api/v1"
		for i := 2; i < len(os.Args); i++ {
			if os.Args[i] == "--api" && i+1 < len(os.Args) {
				cfg.APIBase = os.Args[i+1]
				i++
			} else if os.Args[i] == "--folder" && i+1 < len(os.Args) {
				cfg.FolderID = os.Args[i+1]
				i++
			}
		}
		saveConfig(cfg)
		fmt.Println("✅ Configuração salva.")

	default:
		printHelp()
	}
}

func printHelp() {
	fmt.Print(`
╔══════════════════════════════════╗
║     DropMidia Agent v1.0         ║
║     CLI de Sincronização         ║
╚══════════════════════════════════╝

Comandos:
  login <email> <senha>          Autentica e salva token
  push [--dir .] [--folder uuid] Envia arquivos para o servidor
  pull [--dir .] [--folder uuid] Baixa uma pasta e seus arquivos do servidor
  config [--api url] [--folder]  Configura o agente

Exemplos:
  dropmidia login admin@dropmidia.local Admin@123
  dropmidia push --dir D:\videos --folder <uuid-da-pasta>
  dropmidia pull --dir D:\downloads --folder <uuid-da-pasta>
  dropmidia config --api http://191.248.196.8:3001/api/v1

`)
}
