package no.kristo.skjold.tillit

import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri

/** Bare en startkrok: Android lager den før Application.onCreate. Den leverer ingen data. */
class TillitStart : ContentProvider() {
  override fun onCreate(): Boolean { Tillit.installer(); return true }
  override fun query(uri: Uri, p: Array<String>?, s: String?, a: Array<String>?, o: String?) = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, v: ContentValues?): Uri? = null
  override fun delete(uri: Uri, s: String?, a: Array<String>?) = 0
  override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<String>?) = 0
}
