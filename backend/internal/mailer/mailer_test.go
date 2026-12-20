package mailer

import (
	"bufio"
	"context"
	"fmt"
	"net"
	"strings"
	"testing"
	"time"
)

func TestSMTPFinalResponse(t *testing.T) {
	for _, status := range []string{"250 accepted", "550 rejected"} {
		t.Run(status, func(t *testing.T) {
			server, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer server.Close()
			delivered := make(chan string, 1)
			go func() {
				conn, err := server.Accept()
				if err != nil {
					return
				}
				defer conn.Close()
				conn.SetDeadline(time.Now().Add(5 * time.Second))
				fmt.Fprint(conn, "220 localhost\r\n")
				reader := bufio.NewReader(conn)
				var recipient string
				for {
					line, err := reader.ReadString('\n')
					if err != nil {
						return
					}
					answer := "250 ok"
					switch {
					case strings.HasPrefix(line, "EHLO"):
						answer = "250-localhost\r\n250 AUTH PLAIN"
					case strings.HasPrefix(line, "AUTH"):
						answer = "235 authenticated"
					case strings.HasPrefix(line, "RCPT"):
						recipient = strings.TrimSpace(line)
					case strings.HasPrefix(line, "DATA"):
						fmt.Fprint(conn, "354 continue\r\n")
						for {
							part, err := reader.ReadString('\n')
							if err != nil {
								return
							}
							if part == ".\r\n" {
								break
							}
						}
						delivered <- recipient
						answer = status
					case strings.HasPrefix(line, "QUIT"):
						fmt.Fprint(conn, "221 bye\r\n")
						return
					}
					fmt.Fprint(conn, answer+"\r\n")
				}
			}()
			m := NewSMTPMailer("127.0.0.1", server.Addr().(*net.TCPAddr).Port, "test", "test", "from@example.net", "SharedSpace", false, nil)
			err = m.Send(context.Background(), "guest@example.net", "Обращение №1", "<p>Ответ</p>", "Ответ")
			if (err == nil) != strings.HasPrefix(status, "250") {
				t.Fatal(status, err)
			}
			select {
			case recipient := <-delivered:
				if recipient != "RCPT TO:<guest@example.net>" {
					t.Fatal(recipient)
				}
			case <-time.After(time.Second):
				t.Fatal("no message")
			}
		})
	}
}
