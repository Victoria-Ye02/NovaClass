import os
import ssl
import pymysql
import chromadb
from dotenv import load_dotenv

load_dotenv()

def get_chroma():
    """ChromaDB 서버 연결"""
    client = chromadb.HttpClient(
        host=os.getenv("CHROMA_HOST"),
        port=int(os.getenv("CHROMA_PORT"))
    )
    return client.get_collection("topik_collection")

def get_mysql():
    """MySQL 서버 연결 (MYSQL_SSL=true면 TiDB Cloud용 TLS 사용)"""
    # 기본 컨텍스트는 서버 인증서까지 검증한다 (빈 dict는 암호화만 하고 검증하지 않음)
    ssl_opts = {"ssl": ssl.create_default_context()} if os.getenv("MYSQL_SSL", "").lower() == "true" else {}
    conn = pymysql.connect(
        host=os.getenv("MYSQL_HOST"),
        port=int(os.getenv("MYSQL_PORT")),
        user=os.getenv("MYSQL_USER"),
        password=os.getenv("MYSQL_PASSWORD"),
        database=os.getenv("MYSQL_DATABASE", "nova_class"),
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        **ssl_opts
    )
    return conn
