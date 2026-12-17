#pragma once

#include <windows.h>
#include <wincodec.h>
#include <wrl/client.h>
#include <cstdint>
#include <vector>

// Windows can synthesize CF_BITMAP from DIB and DIBV5 screenshots. WIC takes
// its own copy, so the clipboard is never held while compressing the image.
inline HRESULT ClipboardImage(HWND owner, std::vector<uint8_t>& bytes) {
  using Microsoft::WRL::ComPtr;
  const UINT png = RegisterClipboardFormatW(L"PNG");
  if (!IsClipboardFormatAvailable(png) && !IsClipboardFormatAvailable(CF_BITMAP))
    return S_FALSE;
  ComPtr<IWICImagingFactory> factory;
  HRESULT hr = CoCreateInstance(CLSID_WICImagingFactory, nullptr,
                                CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory));
  if (FAILED(hr)) return hr;
  if (!OpenClipboard(owner)) return E_FAIL;
  // Prefer the original PNG to preserve alpha in copied web images.
  const auto raw = static_cast<HGLOBAL>(GetClipboardData(png));
  if (raw) {
    const auto size = GlobalSize(raw);
    const auto data = static_cast<const uint8_t*>(GlobalLock(raw));
    if (data) {
      if (size >= 8 && memcmp(data, "\x89PNG\r\n\x1a\n", 8) == 0)
        bytes.assign(data, data + size);
      GlobalUnlock(raw);
    }
  }
  if (!bytes.empty()) {
    CloseClipboard();
    return S_OK;
  }
  ComPtr<IWICBitmap> bitmap;
  const auto source = static_cast<HBITMAP>(GetClipboardData(CF_BITMAP));
  hr = source ? factory->CreateBitmapFromHBITMAP(
                    source, nullptr, WICBitmapIgnoreAlpha, &bitmap)
              : E_FAIL;
  CloseClipboard();
  if (FAILED(hr)) return hr;

  ComPtr<IStream> stream;
  ComPtr<IWICBitmapEncoder> encoder;
  ComPtr<IWICBitmapFrameEncode> frame;
  hr = CreateStreamOnHGlobal(nullptr, TRUE, &stream);
  if (SUCCEEDED(hr)) hr = factory->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder);
  if (SUCCEEDED(hr)) hr = encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache);
  if (SUCCEEDED(hr)) hr = encoder->CreateNewFrame(&frame, nullptr);
  if (SUCCEEDED(hr)) hr = frame->Initialize(nullptr);
  if (SUCCEEDED(hr)) hr = frame->WriteSource(bitmap.Get(), nullptr);
  if (SUCCEEDED(hr)) hr = frame->Commit();
  if (SUCCEEDED(hr)) hr = encoder->Commit();
  if (FAILED(hr)) return hr;

  STATSTG info{};
  hr = stream->Stat(&info, STATFLAG_NONAME);
  if (FAILED(hr) || info.cbSize.HighPart || !info.cbSize.LowPart) return E_FAIL;
  hr = stream->Seek({}, STREAM_SEEK_SET, nullptr);
  if (FAILED(hr)) return hr;
  bytes.resize(info.cbSize.LowPart);
  return stream->Read(bytes.data(), info.cbSize.LowPart, nullptr) == S_OK ? S_OK : E_FAIL;
}
