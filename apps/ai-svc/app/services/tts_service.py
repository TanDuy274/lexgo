import os
import uuid
import tempfile
import logging
import subprocess
import edge_tts
from minio import Minio
from pydub import AudioSegment

from app.core.config import settings

logger = logging.getLogger(__name__)

def _fix_mp3_duration(file_path: str) -> None:
    """
    Re-encode MP3 với ffmpeg để thêm IDv3 Xing header,
    giúp trình duyệt (Chrome/Safari) hiển thị đúng thời lượng.
    """
    fixed_path = file_path + ".fixed.mp3"
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", file_path, "-c:a", "libmp3lame", "-q:a", "4", fixed_path],
            capture_output=True,
            check=True
        )
        os.replace(fixed_path, file_path)
    except Exception as e:
        logger.warning(f"[TTS] ffmpeg re-encode failed (sẽ dùng file gốc): {e}")
        if os.path.exists(fixed_path):
            os.remove(fixed_path)

# Initialize MinIO client
minio_client = Minio(
    f"{settings.minio_endpoint}:{settings.minio_port}",
    access_key=settings.minio_access_key,
    secret_key=settings.minio_secret_key,
    secure=settings.minio_secure,
)

# Giọng đọc từ vựng theo ngôn ngữ: (accent, giọng edge-tts); phần tử đầu là giọng chính (= audio_url).
# Tiếng Anh có Mỹ + Anh như từ điển Cambridge / Oxford (đề TOEIC cũng dùng nhiều giọng).
VOICES_BY_LANGUAGE: dict[str, list[tuple[str, str]]] = {
    "en": [("us", "en-US-GuyNeural"), ("uk", "en-GB-RyanNeural")],
    "zh": [("cn", "zh-CN-YunxiNeural")],
    "ja": [("jp", "ja-JP-KeitaNeural")],
}


async def generate_word_audios(word: str, language: str = "en") -> dict[str, str]:
    """Đọc một từ bằng mọi giọng của ngôn ngữ → {accent: url}; giọng nào lỗi thì bỏ qua."""
    out: dict[str, str] = {}
    for accent, voice in VOICES_BY_LANGUAGE.get(language, VOICES_BY_LANGUAGE["en"]):
        try:
            url = await generate_audio_from_text(word, voice=voice, folder="vocabulary")
            if url:
                out[accent] = url
        except Exception as e:  # mạng / edge-tts lỗi một giọng: giữ các giọng còn lại
            logger.error(f"[TTS] Lỗi giọng {voice} cho '{word}': {e}")
    return out


async def generate_audio_from_text(text: str, voice: str = "en-US-GuyNeural", folder: str = "passages") -> str:
    """
    Sinh audio từ text bằng thư viện edge-tts và upload lên MinIO.
    Trả về public URL của audio file.
    """
    if not text:
        return ""

    file_id = str(uuid.uuid4())
    object_key = f"{folder}/{file_id}.mp3"
    
    # 1. Sinh audio vào thư mục tạm
    temp_dir = tempfile.gettempdir()
    temp_file_path = os.path.join(temp_dir, f"{file_id}.mp3")
    
    try:
        logger.info(f"[TTS] Đang sinh audio cho '{object_key}' với giọng '{voice}'...")
        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(temp_file_path)
        
        # Fix duration header để Chrome hiển thị đúng thời lượng
        _fix_mp3_duration(temp_file_path)
        
        # 2. Upload file lên MinIO
        logger.info(f"[TTS] Đang upload '{object_key}' lên MinIO...")
        
        # Kiểm tra bucket tồn tại chưa
        if not minio_client.bucket_exists(settings.minio_bucket):
            minio_client.make_bucket(settings.minio_bucket)
            logger.info(f"Bucket {settings.minio_bucket} created.")
            
        minio_client.fput_object(
            bucket_name=settings.minio_bucket,
            object_name=object_key,
            file_path=temp_file_path,
            content_type="audio/mpeg"
        )
        
        # 3. Trả về public URL
        # URL public có dạng: http://localhost:9000/content/passages/...
        public_url = f"{settings.minio_public_base_url}/{settings.minio_bucket}/{object_key}"
        logger.info(f"[TTS] Thành công: {public_url}")
        return public_url
        
    except Exception as e:
        logger.error(f"[TTS] Lỗi sinh/upload audio: {e}")
        return ""
    finally:
        if os.path.exists(temp_file_path):
            try:
                os.remove(temp_file_path)
            except:
                pass

async def _generate_single_audio_file(text: str, voice: str) -> str:
    """Sinh file mp3 tạm thời cho một đoạn text."""
    temp_dir = tempfile.gettempdir()
    file_id = str(uuid.uuid4())
    temp_file_path = os.path.join(temp_dir, f"{file_id}.mp3")
    communicate = edge_tts.Communicate(text, voice)
    await communicate.save(temp_file_path)
    # Fix duration header để Chrome hiển thị đúng thời lượng
    _fix_mp3_duration(temp_file_path)
    return temp_file_path

async def generate_audio_with_pauses(parts: list[str], pause_ms: int = 1500, voice: str = "en-US-JennyNeural", folder: str = "questions") -> str:
    """
    Sinh audio cho nhiều đoạn text, chèn thêm khoảng im lặng (silence) ở giữa.
    Sử dụng pydub để mix MP3.
    """
    if not parts:
        return ""
        
    temp_dir = tempfile.gettempdir()
    final_file_id = str(uuid.uuid4())
    final_file_path = os.path.join(temp_dir, f"{final_file_id}.mp3")
    
    try:
        logger.info(f"[TTS] Đang sinh {len(parts)} file MP3 rời rạc và nối lại với pause {pause_ms}ms...")
        
        # 1. Tạo các file audio tạm thời cho từng phần
        audio_segments = []
        for part in parts:
            if not part.strip():
                continue
            tmp_path = await _generate_single_audio_file(part, voice)
            segment = AudioSegment.from_mp3(tmp_path)
            audio_segments.append(segment)
            # Dọn file tạm
            os.remove(tmp_path)
            
        if not audio_segments:
            return ""
            
        # 2. Nối các đoạn audio bằng khoảng lặng
        silence = AudioSegment.silent(duration=pause_ms)
        final_audio = audio_segments[0]
        for i in range(1, len(audio_segments)):
            final_audio += silence + audio_segments[i]
            
        # 3. Xuất file MP3 hoàn chỉnh
        final_audio.export(final_file_path, format="mp3")
        _fix_mp3_duration(final_file_path)
        
        # 4. Upload lên MinIO
        object_key = f"{folder}/{final_file_id}.mp3"
        logger.info(f"[TTS] Đang upload '{object_key}' lên MinIO...")
        
        if not minio_client.bucket_exists(settings.minio_bucket):
            minio_client.make_bucket(settings.minio_bucket)
            logger.info(f"Bucket {settings.minio_bucket} created.")
            
        minio_client.fput_object(
            bucket_name=settings.minio_bucket,
            object_name=object_key,
            file_path=final_file_path,
            content_type="audio/mpeg"
        )
        
        public_url = f"{settings.minio_public_base_url}/{settings.minio_bucket}/{object_key}"
        logger.info(f"[TTS] Thành công: {public_url}")
        return public_url
        
    except Exception as e:
        logger.error(f"[TTS] Lỗi ghép audio với pydub: {e}")
        return ""
    finally:
        if os.path.exists(final_file_path):
            try:
                os.remove(final_file_path)
            except:
                pass

import re
async def generate_dialogue_audio(transcript: str, folder: str = "passages") -> str:
    """
    Sinh audio cho hội thoại (Part 3). Tự động phân tích các dòng dạng 'Speaker: Text'
    và gán giọng đọc khác nhau cho các speaker.
    """
    if not transcript:
        return ""
        
    lines = transcript.strip().split('\n')
    
    # Tách riêng danh sách giọng đọc theo giới tính
    male_voices = [
        "en-US-GuyNeural",
        "en-GB-RyanNeural",
        "en-AU-WilliamNeural",
        "en-US-ChristopherNeural"
    ]
    female_voices = [
        "en-US-JennyNeural",
        "en-GB-SoniaNeural",
        "en-AU-NatashaNeural",
        "en-US-AriaNeural"
    ]
    
    speaker_voice_map = {}
    male_idx = 0
    female_idx = 0
    
    parts = []
    part_voices = []
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
            
        match = re.match(r'^([a-zA-Z0-9\-\s]+):\s*(.+)$', line)
        if match:
            speaker = match.group(1).strip()
            text = match.group(2).strip()
            
            if speaker not in speaker_voice_map:
                speaker_lower = speaker.lower()
                # Đoán giới tính dựa vào tên
                # Nhãn chuẩn đề: W / M / W2 / M2 (người thứ hai cùng giới nhận giọng khác)
                if re.fullmatch(r"w\d?", speaker_lower):
                    speaker_voice_map[speaker] = female_voices[female_idx % len(female_voices)]
                    female_idx += 1
                elif re.fullmatch(r"m\d?", speaker_lower):
                    speaker_voice_map[speaker] = male_voices[male_idx % len(male_voices)]
                    male_idx += 1
                elif "woman" in speaker_lower or "female" in speaker_lower or "girl" in speaker_lower or "w" == speaker_lower or "f" == speaker_lower:
                    speaker_voice_map[speaker] = female_voices[female_idx % len(female_voices)]
                    female_idx += 1
                elif "man" in speaker_lower or "male" in speaker_lower or "boy" in speaker_lower or "m" == speaker_lower:
                    speaker_voice_map[speaker] = male_voices[male_idx % len(male_voices)]
                    male_idx += 1
                else:
                    # Nếu không rõ, xen kẽ nam/nữ ngẫu nhiên dựa trên tổng số speaker đã gán
                    if len(speaker_voice_map) % 2 == 0:
                        speaker_voice_map[speaker] = male_voices[male_idx % len(male_voices)]
                        male_idx += 1
                    else:
                        speaker_voice_map[speaker] = female_voices[female_idx % len(female_voices)]
                        female_idx += 1
                
            parts.append(text)
            part_voices.append(speaker_voice_map[speaker])
        else:
            # Nếu không parse được speaker, dùng giọng cuối cùng đã dùng hoặc mặc định
            parts.append(line)
            part_voices.append(part_voices[-1] if part_voices else male_voices[0])
            
    if not parts:
        return ""
        
    temp_dir = tempfile.gettempdir()
    final_file_id = str(uuid.uuid4())
    final_file_path = os.path.join(temp_dir, f"{final_file_id}.mp3")
    
    try:
        logger.info(f"[TTS] Đang sinh {len(parts)} segments cho hội thoại có {len(speaker_voice_map)} speakers...")
        
        audio_segments = []
        for i in range(len(parts)):
            text = parts[i]
            voice = part_voices[i]
            tmp_path = await _generate_single_audio_file(text, voice)
            segment = AudioSegment.from_mp3(tmp_path)
            audio_segments.append(segment)
            os.remove(tmp_path)
            
        if not audio_segments:
            return ""
            
        # Nối với pause ngắn (vd: 500ms giữa các câu hội thoại)
        pause_ms = 500
        silence = AudioSegment.silent(duration=pause_ms)
        final_audio = audio_segments[0]
        for i in range(1, len(audio_segments)):
            final_audio += silence + audio_segments[i]
            
        final_audio.export(final_file_path, format="mp3")
        _fix_mp3_duration(final_file_path)
        
        object_key = f"{folder}/{final_file_id}.mp3"
        logger.info(f"[TTS] Đang upload dialogue '{object_key}' lên MinIO...")
        
        if not minio_client.bucket_exists(settings.minio_bucket):
            minio_client.make_bucket(settings.minio_bucket)
            
        minio_client.fput_object(
            bucket_name=settings.minio_bucket,
            object_name=object_key,
            file_path=final_file_path,
            content_type="audio/mpeg"
        )
        
        public_url = f"{settings.minio_public_base_url}/{settings.minio_bucket}/{object_key}"
        logger.info(f"[TTS] Thành công dialogue: {public_url}")
        return public_url
        
    except Exception as e:
        logger.error(f"[TTS] Lỗi sinh dialogue audio: {e}")
        return ""
    finally:
        if os.path.exists(final_file_path):
            try:
                os.remove(final_file_path)
            except:
                pass


async def merge_audio_with_pydub(paths: list[str], object_key: str, pause_ms: int = 1500, pauses_ms: list[int] = None) -> str:
    """
    Nối nhiều file MP3 (paths) lại với nhau. 
    Nếu `pauses_ms` được cung cấp, sẽ dùng pauses_ms[i-1] làm khoảng lặng trước paths[i].
    Nếu không, dùng mặc định `pause_ms`.
    Upload file kết quả lên MinIO theo object_key.
    Trả về public URL.
    """
    if not paths:
        return ""

    temp_dir = tempfile.gettempdir()
    final_file_id = str(uuid.uuid4())
    final_file_path = os.path.join(temp_dir, f"{final_file_id}.mp3")

    try:
        logger.info(f"[TTS] Đang nối {len(paths)} files với pydub...")
        
        audio_segments = []
        for p in paths:
            if not os.path.exists(p):
                logger.warning(f"[TTS] File không tồn tại để nối: {p}")
                continue
            audio_segments.append(AudioSegment.from_mp3(p))

        if not audio_segments:
            return ""

        final_audio = audio_segments[0]
        for i in range(1, len(audio_segments)):
            current_pause = pauses_ms[i-1] if (pauses_ms and i-1 < len(pauses_ms)) else pause_ms
            if current_pause > 0:
                silence = AudioSegment.silent(duration=current_pause)
                final_audio += silence
            final_audio += audio_segments[i]

        final_audio.export(final_file_path, format="mp3")
        _fix_mp3_duration(final_file_path)

        logger.info(f"[TTS] Đang upload merged audio '{object_key}' lên MinIO...")
        
        if not minio_client.bucket_exists(settings.minio_bucket):
            minio_client.make_bucket(settings.minio_bucket)

        minio_client.fput_object(
            bucket_name=settings.minio_bucket,
            object_name=object_key,
            file_path=final_file_path,
            content_type="audio/mpeg"
        )
        
        public_url = f"{settings.minio_public_base_url}/{settings.minio_bucket}/{object_key}"
        logger.info(f"[TTS] Nối file thành công: {public_url}")
        return public_url
        
    except Exception as e:
        logger.error(f"[TTS] Lỗi khi nối audio: {e}")
        raise
    finally:
        if os.path.exists(final_file_path):
            try:
                os.remove(final_file_path)
            except:
                pass
